import os

from django.core.wsgi import get_wsgi_application

from brick_dnn_site.env_file import load_env_file
from brick_dnn_site.preload import preload

load_env_file()  # settings from the .env file in the repository root, if it exists
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "brick_dnn_site.settings")

application = get_wsgi_application()

# Before the first request, so that threads do not import them at the same time.
preload()
