import Foundation

/// The bridge accepts values only. Scope, category and name ranking precede each state's limit.
struct OpenOutdoorPlaceSearch: Decodable {
  let terms: [String]
  let source: String
  let categories: [String]
  let center: [Double]
  let bounds: [Double]
  // Optional for callers using the original search bridge.
  let catalogs: Set<String>?

  init(_ payload: String) throws {
    guard payload.utf8.count <= 8192 else { throw CocoaError(.fileReadCorruptFile) }
    self = try JSONDecoder().decode(Self.self, from: Data(payload.utf8))
    guard (catalogs?.count ?? 0) <= 100, terms.count <= 8, terms.allSatisfy({ !$0.isEmpty && $0.count <= 200 &&
      $0.allSatisfy { $0.isLetter || $0.isNumber } }),
      ["all","public","private"].contains(source), categories.count <= 100, center.count == 2, bounds.count == 4,
      (-90...90).contains(center[1]), bounds[1] >= -90, bounds[3] <= 90, bounds[1] <= bounds[3]
    else { throw CocoaError(.fileReadCorruptFile) }
  }

  var ranges: [(Double, Double)] {
    let span = bounds[2] - bounds[0]
    if abs(span) >= 360 { return [(-180,180)] }
    let offset = (bounds[0] + 180).truncatingRemainder(dividingBy: 360)
    let left = (offset < 0 ? offset + 360 : offset) - 180
    let right = left + (span < 0 ? span + 360 : span)
    return right > 180 ? [(left,180),(-180,right-360)] : [(left,right)]
  }

  // Only a failed text search needs the FTS vocabulary. A single edit leaves at least
  // one end of the word intact. Check the candidates before generating an FTS expression.
  static let vocabularySQL = """
    SELECT term FROM temp.words WHERE length(term) BETWEEN CAST(? AS INT) AND CAST(? AS INT)
      AND (term GLOB ? OR term GLOB ?) LIMIT 512
    """

  static func oneEdit(_ left: String, _ right: String) -> Bool {
    let a = Array(left), b = Array(right)
    guard abs(a.count - b.count) <= 1 else { return false }
    let i = zip(a,b).prefix(while: { $0.0 == $0.1 }).count
    if a.count != b.count {
      return a.dropFirst(i + (a.count > b.count ? 1 : 0)) == b.dropFirst(i + (b.count > a.count ? 1 : 0))
    }
    if i == a.count { return true }
    if a.dropFirst(i+1) == b.dropFirst(i+1) { return true }
    return i+1 < a.count && a[i] == b[i+1] && a[i+1] == b[i] && a.dropFirst(i+2) == b.dropFirst(i+2)
  }

  func expression(fuzzy: Bool, lookup: ([String]) throws -> [[String]]) throws -> String {
    try terms.map { token -> String in
      var choices = ["\"\(token)\"*"]
      if fuzzy, (4...40).contains(token.count) {
        let half = (token.count-1)/2
        let words = try lookup([String(token.count-1), String(token.count+1),
          String(token.prefix(half))+"*", "*"+String(token.suffix(half))])
        for row in words {
          let word = row[0]
          if word != token && word.allSatisfy({ $0.isLetter || $0.isNumber }) && Self.oneEdit(token, word) {
            choices.append("\"\(word)\"")
            if choices.count == 12 { break }
          }
        }
      }
      return "(" + choices.joined(separator: " OR ") + ")"
    }.joined(separator: " AND ")
  }

  // Explicit join order lets FTS or the R-tree narrow candidates before reading JSON.
  // Keep the projection small. Full visitor metadata is fetched when a place opens.
  static let textSource = "search CROSS JOIN features f ON f.ordinal=search.rowid CROSS JOIN spatial s ON s.ordinal=f.ordinal WHERE search MATCH ?1"
  // A wide map can intersect the entire catalog. Rank small R-tree records before
  // opening feature pages. Extra candidates allow for boundaries and category aliases.
  static let areaSource = """
    (SELECT *, min(abs((west+east)/2-?7),360-abs((west+east)/2-?7))*?9 AS deltaX,
        (south+north)/2-?8 AS deltaY
     FROM spatial
     WHERE east>=CAST(?2 AS REAL) AND west<=CAST(?3 AS REAL)
       AND north>=CAST(?4 AS REAL) AND south<=CAST(?5 AS REAL)
       AND (west+east)/2 BETWEEN CAST(?2 AS REAL)-0.00002 AND CAST(?3 AS REAL)+0.00002
       AND (south+north)/2 BETWEEN CAST(?4 AS REAL)-0.00002 AND CAST(?5 AS REAL)+0.00002
       AND (?1='' OR ordinal IN (SELECT rowid FROM search WHERE search MATCH ?1))
     ORDER BY deltaX*deltaX+deltaY*deltaY, ordinal LIMIT 80) s
    CROSS JOIN features f ON f.ordinal=s.ordinal WHERE 1
    """
  static let candidateSQL = """
    WITH candidates AS (
      SELECT f.id, json_extract(f.summary,'$.bounds') AS box,
        json_extract(f.summary,'$.properties.name') AS name,
        json_extract(f.summary,'$.properties.kind') AS kind,
        json_extract(f.summary,'$.properties.category') AS category,
        json_extract(f.summary,'$.properties.unit') AS unit,
        json_extract(f.summary,'$.properties.sourceId') AS source,
        (s.west+s.east)/2 AS x, (s.south+s.north)/2 AS y
      FROM __SOURCE__
      AND s.east>=CAST(?2 AS REAL) AND s.west<=CAST(?3 AS REAL)
      AND s.north>=CAST(?4 AS REAL) AND s.south<=CAST(?5 AS REAL)
      AND kind!='boundary'
      AND (?6='[]' OR (kind='poi' AND json_extract(f.summary,'$.properties.category') IN (SELECT value FROM json_each(?6))))
    ), ranked AS (
      SELECT *, min(abs(x-?7),360-abs(x-?7))*?9 AS dx, y-?8 AS dy
      FROM candidates
      WHERE x BETWEEN CAST(?2 AS REAL)-0.00002 AND CAST(?3 AS REAL)+0.00002
        AND y BETWEEN CAST(?4 AS REAL)-0.00002 AND CAST(?5 AS REAL)+0.00002
    )
    SELECT json_object('id',id,'state',?11,'bounds',json(box),'properties',
      json_object('id',id,'name',substr(name,1,200),'unit',substr(unit,1,200),'kind',kind,
      'category',substr(category,1,80),'sourceId',substr(source,1,120),'origin',?12))
    FROM ranked
    ORDER BY CASE WHEN ?10='' OR lower(name)=?10 THEN 0 WHEN instr(lower(name),?10)=1 THEN 1
      WHEN instr(lower(name),?10)>1 THEN 2 ELSE 3 END, dx*dx+dy*dy, id
    LIMIT 30
    """

  func candidates(state: String, channel: String, fuzzy: Bool, read: (String,[String]) throws -> [[String]]) throws -> [String] {
    var match = try expression(fuzzy: fuzzy) { try read(Self.vocabularySQL, $0) }
    if !categories.isEmpty {
      let selected = categories.map { "\"" + $0.replacingOccurrences(of: "\"", with: "\"\"") + "\"" }
      let filter = "category : (" + selected.joined(separator: " OR ") + ")"
      match = match.isEmpty ? filter : match + " AND " + filter
    }
    let sql = Self.candidateSQL.replacingOccurrences(of: "__SOURCE__", with: terms.isEmpty ? Self.areaSource : Self.textSource)
    let filters = String(decoding: try JSONEncoder().encode(categories), as: UTF8.self)
    var results: [String] = []
    for (west,east) in ranges {
      let args = [match,String(west),String(east),String(bounds[1]),String(bounds[3]),filters,
        String(center[0]),String(center[1]),String(cos(center[1] * .pi / 180)),terms.joined(separator: " "),state,channel+"-catalog"]
      for row in try read(sql,args) where row[0].utf8.count <= 2048 { results.append(row[0]) }
    }
    return results
  }
}
