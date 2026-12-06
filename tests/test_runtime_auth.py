import unittest
from unittest.mock import patch
import asyncio
from app import _bearer_token, _user_is_valid, _profile_is_active, _verify_supabase_user, health_predict_post


class RuntimeIdentityTests(unittest.TestCase):
    def test_bearer_token_is_required_and_trimmed(self):
        class Headers(dict):
            pass
        class Request:
            headers = Headers({"authorization": "Bearer  abc "})
        self.assertEqual(_bearer_token(Request()), "abc")
        Request.headers = Headers({})
        self.assertEqual(_bearer_token(Request()), "")

    def test_anonymous_and_missing_identity_are_rejected(self):
        self.assertFalse(_user_is_valid({"id": "user-1", "is_anonymous": True}))
        self.assertFalse(_user_is_valid({"is_anonymous": False}))
        self.assertTrue(_user_is_valid({"id": "user-1", "is_anonymous": False}))

    def test_only_single_active_profile_is_accepted(self):
        self.assertTrue(_profile_is_active([{"account_status": "active"}]))
        self.assertFalse(_profile_is_active([{"account_status": "suspended"}]))
        self.assertFalse(_profile_is_active([]))
        self.assertFalse(_profile_is_active([{"account_status": "active"}, {"account_status": "active"}]))

    def test_supabase_auth_and_active_profile_are_both_required(self):
        class FakeResponse:
            def __init__(self, payload):
                import json
                self.payload = json.dumps(payload).encode("utf-8")
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
            def read(self, limit):
                return self.payload

        responses = [
            FakeResponse({"id": "user-1", "is_anonymous": False}),
            FakeResponse([{"account_status": "active"}]),
            FakeResponse(True),
        ]
        with patch.dict("os.environ", {"SUPABASE_URL": "https://example.supabase.co", "SUPABASE_PUBLISHABLE_KEY": "public-key"}):
            with patch("app.urllib.request.urlopen", side_effect=responses) as urlopen:
                self.assertEqual(_verify_supabase_user("valid-token"), ("user-1", 200, "ok"))
                self.assertEqual(urlopen.call_count, 3)

    def test_anonymous_session_is_rejected_before_profile_lookup(self):
        class FakeResponse:
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
            def read(self, limit):
                return b'{"id":"anon-1","is_anonymous":true}'

        with patch.dict("os.environ", {"SUPABASE_URL": "https://example.supabase.co", "SUPABASE_PUBLISHABLE_KEY": "public-key"}):
            with patch("app.urllib.request.urlopen", return_value=FakeResponse()) as urlopen:
                self.assertEqual(_verify_supabase_user("anonymous-token"), (None, 401, "signed_in_user_required"))
                self.assertEqual(urlopen.call_count, 1)

    def test_missing_execute_permission_is_rejected(self):
        class FakeResponse:
            def __init__(self, payload):
                import json
                self.payload = json.dumps(payload).encode("utf-8")
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
            def read(self, limit):
                return self.payload

        responses = [
            FakeResponse({"id": "user-1", "is_anonymous": False}),
            FakeResponse([{"account_status": "active"}]),
            FakeResponse(False),
        ]
        with patch.dict("os.environ", {"SUPABASE_URL": "https://example.supabase.co", "SUPABASE_PUBLISHABLE_KEY": "public-key"}):
            with patch("app.urllib.request.urlopen", side_effect=responses):
                self.assertEqual(_verify_supabase_user("client-token"), (None, 403, "execute_permission_required"))


class RuntimeHealthTests(unittest.TestCase):
    def test_health_predict_requires_identity_and_sandbox(self):
        degraded = {
            "status": "degraded",
            "identity": {"configured": False},
            "sandbox": {"ready": True},
        }
        with patch("app.health_response", return_value=degraded):
            response = asyncio.run(health_predict_post())
        self.assertEqual(response.status_code, 503)

    def test_health_predict_succeeds_only_when_fully_ready(self):
        ready = {
            "status": "ok",
            "identity": {"configured": True},
            "sandbox": {"ready": True},
        }
        with patch("app.health_response", return_value=ready):
            response = asyncio.run(health_predict_post())
        self.assertEqual(response.status_code, 200)


if __name__ == "__main__":
    unittest.main()
