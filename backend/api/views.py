from django.conf import settings
from django.http import HttpResponse
from django.template import TemplateDoesNotExist
from django.template.loader import render_to_string
from rest_framework.decorators import api_view
from rest_framework.response import Response


@api_view(["GET"])
def health(request):
    return Response(
        {
            "status": "ok",
            "providers": {"tomtom_configured": bool(settings.TOMTOM_API_KEY)},
        }
    )


def spa_index(request):
    """Serve the built React app's index.html (production single-service deploy)."""
    try:
        return HttpResponse(render_to_string("index.html", request=request))
    except TemplateDoesNotExist:
        return HttpResponse(
            "Frontend not built. Run the Vite dev server (npm run dev) or `npm run build`.",
            status=404,
            content_type="text/plain",
        )
