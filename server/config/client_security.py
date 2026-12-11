"""Native origins and request limits are transport boundaries."""
from django.conf import settings
from django.http import JsonResponse, HttpResponse
from django.core.cache import cache
from django.core.exceptions import RequestDataTooBig


class ClientSecurityMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path_info
        if not path.startswith('/api/'):
            return self.get_response(request)
        origin = request.headers.get('Origin')
        if origin and origin not in settings.CLIENT_ALLOWED_ORIGINS and origin != f'{request.scheme}://{request.get_host()}':
            return JsonResponse({'detail': 'Origin is not allowed'}, status=403)
        def cors(response):
            if origin in settings.CLIENT_ALLOWED_ORIGINS:
                response['Access-Control-Allow-Origin'] = origin
                response['Vary'] = 'Origin'
                response['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS'
                response['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-Client-Version, X-Client-Platform, X-Api-Version'
                response['Access-Control-Max-Age'] = '600'
            return response
        if request.method == 'OPTIONS':
            return cors(HttpResponse(status=204))
        if request.method in {'POST', 'PUT', 'PATCH', 'DELETE'}:
            if settings.CLIENT_ENFORCE_VERSIONS and path in {'/api/profile/save/', '/api/leaderboard/submit/'}:
                from apps.release.client_manifest import load_manifest, version
                manifest = load_manifest()
                platform = manifest['platforms'].get(request.headers.get('X-Client-Platform'))
                try:
                    compatible = bool(platform) and version(request.headers.get('X-Client-Version')) >= version(platform['min_supported_client_version']) and request.headers.get('X-Api-Version') in manifest['supported_api_versions']
                except (ValueError, TypeError): compatible = False
                if not compatible:
                    return cors(JsonResponse({'code': 'client_update_required', 'detail': '客户端需要更新；本地数据仍可使用'}, status=403))
            try:
                if int(request.META.get('CONTENT_LENGTH') or 0) > settings.DATA_UPLOAD_MAX_MEMORY_SIZE:
                    return cors(JsonResponse({'detail': 'Payload too large'}, status=413))
            except ValueError:
                return cors(JsonResponse({'detail': 'Invalid Content-Length'}, status=400))
            scope = next((name for name, prefix in settings.CLIENT_RATE_PATHS.items() if path.startswith(prefix)), 'write')
            key = 'client-rate:' + scope + ':' + request.META.get('REMOTE_ADDR', 'unknown')
            if cache.add(key, 1, 60): used = 1
            else:
                try: used = cache.incr(key)
                except ValueError: used = 1
            if used > settings.CLIENT_RATE_LIMITS[scope]:
                response = JsonResponse({'detail': '请求过于频繁，请稍后重试'}, status=429)
                response['Retry-After'] = '60'
                return cors(response)
        try: response = self.get_response(request)
        except RequestDataTooBig: response = JsonResponse({'detail': 'Payload too large'}, status=413)
        return cors(response)
