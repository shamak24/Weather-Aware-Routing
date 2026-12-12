from django.urls import include, path, re_path

from api.views import spa_index

urlpatterns = [
    path("api/", include("api.urls")),
    re_path(r"^(?!api/|static/).*$", spa_index, name="spa"),
]
