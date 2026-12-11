from django.test import TestCase, override_settings
from django.urls import get_script_prefix, set_script_prefix


@override_settings(ROOT_URLCONF='config.urls_native', FORCE_SCRIPT_NAME='/rogue')
class NativeRouteTests(TestCase):
    def test_dashboard_and_logout_keep_mount_prefix(self):
        previous = get_script_prefix()
        set_script_prefix('/rogue/')
        self.addCleanup(set_script_prefix, previous)
        response = self.client.get('/admin/dashboard/', SCRIPT_NAME='/rogue')
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response['Location'].startswith('/rogue/admin/login/'))
        self.assertIn('next=/rogue/admin/dashboard/', response['Location'])
        response = self.client.get('/admin/logout-to-game/', SCRIPT_NAME='/rogue')
        self.assertEqual(response['Location'], '/rogue/?logout=1')
