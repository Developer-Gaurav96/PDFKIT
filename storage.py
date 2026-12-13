import os
from urllib.parse import urlparse

from dotenv import load_dotenv
from supabase import create_client

load_dotenv(".env")

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SECRET_KEY = os.getenv("SUPABASE_SECRET_KEY")

BUCKET_NAME = "pdfkit-temp"

if not SUPABASE_URL or not SUPABASE_SECRET_KEY:
    raise RuntimeError("Supabase environment variables are missing.")

supabase = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)
storage = supabase.storage.from_(BUCKET_NAME)


def get_tus_endpoint():
    project_host = urlparse(SUPABASE_URL).hostname
    project_id = project_host.split(".")[0]

    return (
        f"https://{project_id}.storage.supabase.co"
        "/storage/v1/upload/resumable"
    )


def create_upload_token(path):
    response = storage.create_signed_upload_url(path)

    return {
        "path": response["path"],
        "token": response["token"]
    }


def download_file(path):
    return storage.download(path)


def upload_file(path, file_data, content_type):
    return storage.upload(
        path,
        file_data,
        {
            "content-type": content_type,
            "upsert": "false"
        }
    )


def create_download_url(path, expires_in=900):
    response = storage.create_signed_url(
        path,
        expires_in,
        {"download": True}
    )

    return response.get("signedURL") or response.get("signedUrl")


def delete_files(paths):
    if not paths:
        return

    return storage.remove(paths)

