import io
import os
import sys
import unittest
import urllib.error
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "sdk", "python"))

from crypto_news import CryptoNews  # noqa: E402


class BaseUrlTests(unittest.TestCase):
    def test_default(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertEqual(CryptoNews().base_url, "https://cryptocurrency.cv")

    def test_env_override_trims_slash(self):
        with mock.patch.dict(os.environ, {"CRYPTO_NEWS_API_URL": "https://news.example/"}):
            self.assertEqual(CryptoNews().base_url, "https://news.example")

    def test_http_only_for_localhost(self):
        with self.assertRaises(ValueError):
            CryptoNews(base_url="http://news.example")
        self.assertEqual(CryptoNews(base_url="http://localhost:3000").base_url, "http://localhost:3000")


class ErrorTests(unittest.TestCase):
    def test_http_error_names_status_and_env_var(self):
        error = urllib.error.HTTPError("u", 402, "Payment Required", {}, io.BytesIO(b""))
        with mock.patch("urllib.request.urlopen", side_effect=error):
            with self.assertRaisesRegex(RuntimeError, r"HTTP 402[\s\S]*CRYPTO_NEWS_API_URL"):
                CryptoNews(base_url="https://news.example").get_latest(1)


if __name__ == "__main__":
    unittest.main()
