import ExpoModulesCore
import Foundation
import UIKit

internal enum OpenOutdoorHikeExport {
  static func share(format: String, payload: String, promise: Promise) {
    guard ["gpx", "geojson"].contains(format), !payload.isEmpty else {
      promise.reject("INVALID_EXPORT", "Choose GPX or GeoJSON.")
      return
    }
    guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
      .first(where: { $0.activationState == .foregroundActive }),
      var presenter = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController
    else {
      promise.reject("NO_WINDOW", "Return to the app to export this hike.")
      return
    }
    while let next = presenter.presentedViewController { presenter = next }
    guard presenter.viewIfLoaded?.window != nil, !presenter.isBeingDismissed else {
      promise.reject("NO_WINDOW", "Return to the hike and try again.")
      return
    }
    let directory = FileManager.default.temporaryDirectory
      .appendingPathComponent(UUID().uuidString, isDirectory: true)
    let file = directory.appendingPathComponent("Hike." + format)
    do {
      try OpenOutdoorFilePolicy.prepareDirectory(directory, protection: .complete)
      try Data(payload.utf8).write(to: file, options: [.atomic, .completeFileProtection])
    } catch {
      try? FileManager.default.removeItem(at: directory)
      promise.reject("EXPORT_WRITE", "Could not prepare the hike file.")
      return
    }
    let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
    if let popover = sheet.popoverPresentationController {
      popover.sourceView = presenter.view
      let bounds = presenter.view.bounds
      popover.sourceRect = CGRect(x: bounds.midX, y: bounds.midY, width: 1, height: 1)
      popover.permittedArrowDirections = []
    }
    sheet.completionWithItemsHandler = { _, completed, _, error in
      try? FileManager.default.removeItem(at: directory)
      if error != nil {
        promise.reject("EXPORT_SHARE", "Could not share this hike.")
      } else {
        promise.resolve(completed)
      }
    }
    presenter.present(sheet, animated: true)
  }
}
