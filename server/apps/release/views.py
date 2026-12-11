from django.http import JsonResponse
from .client_manifest import load_manifest


def client_release(request):
    if request.method not in {'GET', 'HEAD'}:
        return JsonResponse({'detail': 'Method not allowed'}, status=405)
    response = JsonResponse(load_manifest())
    response['Cache-Control'] = 'no-cache'
    return response
