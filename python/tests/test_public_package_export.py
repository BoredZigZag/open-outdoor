"""Exercise repository exports without touching actual packages or local settings."""
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from tools.packages import export_public_package_release as exporter


class RepositoryExportTests(unittest.TestCase):
    def test_verified_set_and_rejected_replacements(self):
        config = Path("config/us-state-forestry-agencies.json")
        states = json.loads((exporter.ROOT / config).read_text(encoding="utf-8"))["states"]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / config).parent.mkdir()
            (root / config).write_text(json.dumps({"states": states}), encoding="utf-8")
            backup = root / "backup"
            backup.mkdir()
            output = root / "public-packages" / "US"
            files = []

            def add(name, data):
                path = backup / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
                size, digest = exporter.sha256_file(path)
                files.append({"file": name, "bytes": size, "sha256": digest})

            for state in states:
                code = state["code"]
                add(f"{code}/manifest.json", json.dumps({
                    "publicDistribution": True, "classification": "SOURCE_REDISTRIBUTABLE"
                }).encode())
                for name in ("DATA_NOTICES.md", "state.sqlite", "outdoors.geojson", "index.json"):
                    add(f"{code}/{name}", b"fixture")
            add("inventory.json", b"{}")
            add("loader-inventory.json", b"{}")
            receipt = backup / "backup-receipt.json"
            receipt.write_text(json.dumps({
                "channel": "public", "complete": True, "fingerprint": "fixture",
                "verifiedAt": "2026-10-24", "files": files,
            }), encoding="utf-8")

            with patch.object(exporter, "ROOT", root), patch.object(exporter, "PACKAGE_DIRECTORY", output):
                result = exporter.export_to_repository(backup)
                self.assertEqual(result["assetCount"], 55)
                archive = output / "open-outdoor-US-CO.zip"
                with zipfile.ZipFile(archive) as package:
                    self.assertEqual(package.read("CO/state.sqlite"), b"fixture")
                self.assertIn(exporter.sha256_file(archive)[1], (output / "SHA256SUMS.txt").read_text())
                archive.write_bytes(b"prior version")
                (backup / "WY/state.sqlite").write_bytes(b"corrupt")
                with self.assertRaisesRegex(ValueError, "checksum mismatch"):
                    exporter.export_to_repository(backup)
                self.assertEqual(archive.read_bytes(), b"prior version")
                (backup / "WY/state.sqlite").write_bytes(b"fixture")
                exporter.export_to_repository(backup)
                self.assertTrue(zipfile.is_zipfile(archive))
                invalid = json.loads(receipt.read_text())
                invalid["files"].append({"file": "CO/private.json"})
                receipt.write_text(json.dumps(invalid))
                with self.assertRaisesRegex(ValueError, "Unexpected public backup file"):
                    exporter.export_to_repository(backup)
