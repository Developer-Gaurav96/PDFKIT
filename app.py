from flask import Flask, render_template, request, jsonify, send_file
from pypdf import PdfWriter, PdfReader
from io import BytesIO
from PIL import Image
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.utils import secure_filename
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from storage import (
    create_upload_token,
    download_file,
    upload_file,
    create_download_url,
    delete_files,
    get_tus_endpoint,
)
import zipfile
import json
import os
import uuid

app = Flask(__name__)

app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024

manifest_serializer = URLSafeTimedSerializer(
    os.environ["SUPABASE_SECRET_KEY"],
    salt="pdfkit-merge-manifest",
)


@app.errorhandler(RequestEntityTooLarge)
def handle_file_too_large(error):
    return jsonify({"error": "The total upload size exceeds the 50 MB limit."}), 413


@app.route("/")
def home():
    return render_template("index.html")


MAX_MERGE_SIZE = 45 * 1024 * 1024


@app.route("/merge")
def merge():
    return render_template("tools/merge.html")


@app.route("/merge/uploads", methods=["POST"])
def create_merge_uploads():

    if request.content_length and request.content_length > 1024 * 1024:
        return jsonify({"error": "Invalid upload request."}), 413

    data = request.get_json(silent=True) or {}
    files = data.get("files")

    if not isinstance(files, list) or len(files) < 2:
        return jsonify({"error": "Please select at least two PDF files."}), 400

    total_size = 0
    validated_files = []

    for file in files:

        if not isinstance(file, dict):
            return jsonify({"error": "Invalid file information."}), 400

        filename = secure_filename(file.get("filename", ""))
        size = file.get("size")

        if not filename or not filename.lower().endswith(".pdf"):
            return jsonify({"error": "Please select valid PDF files."}), 400

        if type(size) is not int or size <= 0:
            return jsonify({"error": f"Invalid file size for {filename}."}), 400

        total_size += size
        validated_files.append({"filename": filename, "size": size})

    if total_size > MAX_MERGE_SIZE:
        return jsonify({"error": "The combined file size must not exceed 45 MB."}), 413

    uploaded_paths = []
    upload_details = []

    try:
        operation_id = str(uuid.uuid4())

        for index, file in enumerate(validated_files):

            path = f"merge/{operation_id}/{index}-{file['filename']}"
            token_data = create_upload_token(path)

            uploaded_paths.append(path)

            upload_details.append(
                {
                    "filename": file["filename"],
                    "size": file["size"],
                    "path": token_data["path"],
                    "token": token_data["token"],
                }
            )

        manifest = manifest_serializer.dumps(
            {
                "files": [
                    {"filename": file["filename"], "path": file["path"]}
                    for file in upload_details
                ]
            }
        )

        return jsonify(
            {
                "files": upload_details,
                "tus_endpoint": get_tus_endpoint(),
                "manifest": manifest,
            }
        )

    except Exception:
        delete_files(uploaded_paths)

        return (
            jsonify(
                {"error": "Unable to prepare your files for upload. Please try again."}
            ),
            500,
        )


@app.route("/merge/process", methods=["POST"])
def process_merge():

    data = request.get_json(silent=True) or {}
    manifest = data.get("manifest")

    if not isinstance(manifest, str):
        return jsonify({"error": "Invalid merge request."}), 400

    try:
        payload = manifest_serializer.loads(manifest, max_age=1800)
        files = payload.get("files")

        if not isinstance(files, list) or len(files) < 2:
            return jsonify({"error": "Invalid merge request."}), 400

        for file in files:
            path = file.get("path", "")

            if not isinstance(path, str) or not path.startswith("merge/"):
                return jsonify({"error": "Invalid file reference."}), 400

    except (BadSignature, SignatureExpired, TypeError, AttributeError):
        return (
            jsonify({"error": "Your upload session has expired. Please try again."}),
            400,
        )

    input_paths = [file["path"] for file in files]
    writer = PdfWriter()
    total_downloaded_size = 0

    try:
        for file in files:

            filename = file["filename"]
            file_data = download_file(file["path"])

            total_downloaded_size += len(file_data)

            if total_downloaded_size > MAX_MERGE_SIZE:
                return (
                    jsonify({"error": "The combined file size must not exceed 45 MB."}),
                    413,
                )

            try:
                reader = PdfReader(BytesIO(file_data))

                if reader.is_encrypted:
                    return jsonify({"error": f"{filename} is password-protected."}), 400

                if len(reader.pages) == 0:
                    return jsonify({"error": f"{filename} contains no pages."}), 400

                writer.append(reader)

            except Exception:
                return jsonify({"error": f"{filename} is not a valid PDF."}), 400

        output = BytesIO()
        writer.write(output)
        output_data = output.getvalue()

        if len(output_data) > MAX_MERGE_SIZE:
            return (
                jsonify({"error": "The merged PDF exceeds the 45 MB output limit."}),
                413,
            )

        output_path = f"merge-results/{uuid.uuid4()}/merged.pdf"

        upload_file(output_path, output_data, "application/pdf")
        download_url = create_download_url(output_path)

        cleanup_token = manifest_serializer.dumps({"cleanup_path": output_path})

        return jsonify(
            {
                "download_url": download_url,
                "filename": "merged.pdf",
                "cleanup_token": cleanup_token,
            }
        )

    except Exception:
        return (
            jsonify(
                {
                    "error": "Something went wrong while merging the PDFs. Please try again."
                }
            ),
            500,
        )

    finally:
        try:
            delete_files(input_paths)
        except Exception as error:
            print(f"Unable to delete temporary files: {error}")


@app.route("/merge/cleanup", methods=["POST"])
def cleanup_merge():

    data = request.get_json(silent=True) or {}
    token = data.get("cleanup_token")

    if not isinstance(token, str):
        return jsonify({"error": "Invalid cleanup request."}), 400

    try:
        payload = manifest_serializer.loads(token, max_age=1800)
        path = payload.get("cleanup_path", "")

        if not isinstance(path, str) or not path.startswith("merge-results/"):
            return jsonify({"error": "Invalid file reference."}), 400

        delete_files([path])

        return jsonify({"success": True})


    except (BadSignature, SignatureExpired, TypeError, AttributeError):
        return jsonify({"error": "Invalid or expired cleanup request."}), 400

    except Exception:
        return jsonify({"error": "Unable to delete the merged PDF."}), 500



@app.route("/split", methods=["GET", "POST"])
def split():

    if request.method == "GET":
        return render_template("tools/split.html")

    uploaded_file = request.files.get("file")

    if not uploaded_file or not uploaded_file.filename:
        return jsonify({"error": "Please select a PDF file"}), 400

    if not uploaded_file.filename.lower().endswith(".pdf"):
        return jsonify({"error": "Please upload a valid PDF file."}), 400

    try:
        reader = PdfReader(uploaded_file)

        if reader.is_encrypted:
            return jsonify({"error": "Password-protected PDFs are not supported."}), 400

        page_count = len(reader.pages)

        if page_count == 0:
            return jsonify({"error": "This PDF contains no pages."}), 400

        return jsonify({"filename": uploaded_file.filename, "page_count": page_count})

    except Exception:
        return (
            jsonify({"error": "Unable to read this PDF. Please upload a valid PDF."}),
            400,
        )


@app.route("/split/process", methods=["POST"])
def process_split():

    uploaded_file = request.files.get("file")
    split_mode = request.form.get("mode")
    page_ranges = request.form.get("ranges", "")

    if not uploaded_file or not uploaded_file.filename:
        return jsonify({"error": "Please select a PDF file."}), 400

    if not uploaded_file.filename.lower().endswith(".pdf"):
        return jsonify({"error": "Please upload a valid PDF file."}), 400

    # Read and validate the PDF
    try:
        reader = PdfReader(uploaded_file)

        if reader.is_encrypted:
            return jsonify({"error": "Password-protected PDFs are not supported."}), 400

        page_count = len(reader.pages)

        if page_count == 0:
            return jsonify({"error": "This PDF contains no pages."}), 400

    except Exception:
        return (
            jsonify({"error": "Unable to read this PDF. Please upload a valid PDF."}),
            400,
        )

    if split_mode not in ("all", "ranges"):
        return jsonify({"error": "Please select a splitting mode."}), 400

    # Decide which pages should go into separate PDFs
    ranges = []

    if split_mode == "all":

        for page in range(1, page_count + 1):
            ranges.append((page, page))

    else:

        if not page_ranges.strip():
            return jsonify({"error": "Please enter page ranges."}), 400

        used_pages = []

        for part in page_ranges.split(","):

            part = part.strip()

            if "-" in part:
                page_parts = part.split("-")

                if len(page_parts) != 2:
                    return (
                        jsonify({"error": "Invalid page range. Example: 1-3, 5-7"}),
                        400,
                    )

                try:
                    start = int(page_parts[0].strip())
                    end = int(page_parts[1].strip())

                except ValueError:
                    return jsonify({"error": "Please enter valid page numbers."}), 400

            else:
                try:
                    start = int(part)
                    end = start

                except ValueError:
                    return jsonify({"error": "Please enter valid page numbers."}), 400

            if start < 1 or end < start or end > page_count:
                return (
                    jsonify(
                        {
                            "error": f"Invalid range: {part}. This PDF has {page_count} pages."
                        }
                    ),
                    400,
                )

            # Prevent selecting the same page more than once
            for page in range(start, end + 1):

                if page in used_pages:
                    return jsonify({"error": "Page ranges must not overlap."}), 400

                used_pages.append(page)

            ranges.append((start, end))

    # Create the PDFs and package them into a ZIP file
    try:
        zip_buffer = BytesIO()

        safe_name = secure_filename(uploaded_file.filename)
        base_name = safe_name.rsplit(".", 1)[0] or "document"

        with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:

            for start, end in ranges:

                writer = PdfWriter()

                for page in range(start, end + 1):
                    writer.add_page(reader.pages[page - 1])

                pdf_buffer = BytesIO()
                writer.write(pdf_buffer)

                if start == end:
                    output_name = f"{base_name}_page_{start}.pdf"
                else:
                    output_name = f"{base_name}_pages_{start}-{end}.pdf"

                zip_file.writestr(output_name, pdf_buffer.getvalue())

        zip_buffer.seek(0)

        return send_file(
            zip_buffer,
            mimetype="application/zip",
            as_attachment=True,
            download_name="split_pdfs.zip",
        )

    except Exception:
        return (
            jsonify(
                {
                    "error": "Something went wrong while splitting the PDF. Please try again."
                }
            ),
            500,
        )


@app.route("/rotate", methods=["GET", "POST"])
def rotate():

    if request.method == "GET":
        return render_template("tools/rotate.html")

    uploaded_file = request.files.get("file")

    if not uploaded_file or not uploaded_file.filename:
        return jsonify({"error": "Please select a PDF file."}), 400

    if not uploaded_file.filename.lower().endswith(".pdf"):
        return jsonify({"error": "Please upload a valid PDF file."}), 400

    try:
        reader = PdfReader(uploaded_file)

        if reader.is_encrypted:
            return jsonify({"error": "Password-protected PDFs are not supported."}), 400

        page_count = len(reader.pages)

        if page_count == 0:
            return jsonify({"error": "This PDF contains no pages."}), 400

        return jsonify({"filename": uploaded_file.filename, "page_count": page_count})

    except Exception:
        return (
            jsonify({"error": "Unable to read this PDF. Please upload a valid PDF."}),
            400,
        )


@app.route("/rotate/process", methods=["POST"])
def process_rotate():

    uploaded_file = request.files.get("file")
    rotations_text = request.form.get("rotations", "")

    if not uploaded_file or not uploaded_file.filename:
        return jsonify({"error": "Please select a PDF file."}), 400

    if not uploaded_file.filename.lower().endswith(".pdf"):
        return jsonify({"error": "Please upload a valid PDF file."}), 400

    try:
        reader = PdfReader(uploaded_file)

        if reader.is_encrypted:
            return jsonify({"error": "Password protected PDFs are not supported."}), 400

        page_count = len(reader.pages)

        if page_count == 0:
            return jsonify({"error": "This PDF contains no pages."}), 400

    except Exception:
        return (
            jsonify({"error": "Unable to read this PDF. Please upload a valid PDF."}),
            400,
        )

    try:
        rotations = json.loads(rotations_text)

        if not isinstance(rotations, dict) or not rotations:
            return jsonify({"error": "Please select pages to rotate."}), 400

        checked_rotations = {}

        for page_number, angle in rotations.items():

            page_number = int(page_number)

            if page_number < 1 or page_number > page_count:
                return (
                    jsonify(
                        {"error": f"Page {page_number} does not exist in this PDF."}
                    ),
                    400,
                )

            if page_number in checked_rotations:
                return jsonify({"error": "A page was selected more than once."}), 400

            if type(angle) is not int or angle not in (90, 180, 270):
                return (
                    jsonify({"error": "Rotation must be 90, 180, or 270 degrees."}),
                    400,
                )

            checked_rotations[page_number] = angle

    except (ValueError, TypeError, json.JSONDecodeError):
        return jsonify({"error": "Invalid rotation settings."}), 400

    try:
        writer = PdfWriter()

        for page in reader.pages:
            writer.add_page(page)

        for page_number, angle in checked_rotations.items():
            writer.pages[page_number - 1].rotate(angle)

        output = BytesIO()
        writer.write(output)
        output.seek(0)

        safe_name = secure_filename(uploaded_file.filename)
        base_name = safe_name.rsplit(".", 1)[0] or "document"

        return send_file(
            output,
            mimetype="application/pdf",
            as_attachment=True,
            download_name=f"{base_name}_rotated.pdf",
        )

    except Exception:
        return (
            jsonify(
                {
                    "error": "Something went wrong while rotating the PDF. Please try again."
                }
            ),
            500,
        )


@app.route("/extract", methods=["GET", "POST"])
def extract():

    if request.method == "GET":
        return render_template("tools/extract.html")

    uploaded_file = request.files.get("file")

    if not uploaded_file or not uploaded_file.filename:
        return jsonify({"error": "Please select a PDF file."}), 400

    if not uploaded_file.filename.lower().endswith(".pdf"):
        return jsonify({"error": "Please upload a valid PDF file."}), 400

    try:
        reader = PdfReader(uploaded_file)

        if reader.is_encrypted:
            return jsonify({"error": "Password-protected PDFs are not supported."}), 400

        page_count = len(reader.pages)

        if page_count == 0:
            return jsonify({"error": "This PDF contains no pages."}), 400

        return jsonify({"filename": uploaded_file.filename, "page_count": page_count})

    except Exception:
        return (
            jsonify({"error": "Unable to read this PDF. Please upload a valid PDF."}),
            400,
        )


@app.route("/extract/process", methods=["POST"])
def process_extract():

    uploaded_file = request.files.get("file")
    page_selection = request.form.get("pages", "")

    if not uploaded_file or not uploaded_file.filename:
        return jsonify({"error": "Please select a PDF file."}), 400

    if not uploaded_file.filename.lower().endswith(".pdf"):
        return jsonify({"error": "Please upload a valid PDF file."}), 400

    try:
        reader = PdfReader(uploaded_file)

        if reader.is_encrypted:
            return jsonify({"error": "Password-protected PDFs are not supported."}), 400

        page_count = len(reader.pages)

        if page_count == 0:
            return jsonify({"error": "This PDF contains no pages."}), 400

    except Exception:
        return (
            jsonify({"error": "Unable to read this PDF. Please upload a valid PDF."}),
            400,
        )

    if not page_selection.strip():
        return jsonify({"error": "Please select at least one page."}), 400

    selected_pages = []

    try:
        for part in page_selection.split(","):

            part = part.strip()

            if "-" in part:
                page_parts = part.split("-")

                if len(page_parts) != 2:
                    return (
                        jsonify({"error": "Invalid PDF range. Example: 1, 2, 5-7"}),
                        400,
                    )

                start = int(page_parts[0].strip())
                end = int(page_parts[1].strip())

            else:
                start = int(part)
                end = start

            if start < 1 or end < start or end > page_count:
                return (
                    jsonify(
                        {
                            "error": f"Invalid page selection: {part}. This PDF has {page_count} pages."
                        }
                    ),
                    400,
                )

            for page in range(start, end + 1):

                if page in selected_pages:
                    return (
                        jsonify(
                            {"error": "A page must not be selected more than once"}
                        ),
                        400,
                    )

                selected_pages.append(page)

    except ValueError:
        return jsonify({"error": "Please enter valid page numbers"}), 400

    try:
        writer = PdfWriter()

        for page in selected_pages:
            writer.add_page(reader.pages[page - 1])

        output = BytesIO()
        writer.write(output)
        output.seek(0)

        safe_name = secure_filename(uploaded_file.filename)
        base_name = safe_name.rsplit(".", 1)[0] or "document"

        return send_file(
            output,
            mimetype="application/pdf",
            as_attachment=True,
            download_name=f"{base_name}_extracted.pdf",
        )

    except Exception:
        return (
            jsonify(
                {
                    "error": "Something went wrong while extracting pages. Please try again."
                }
            ),
            500,
        )


@app.route("/image-to-pdf")
def image_to_pdf():
    return render_template("tools/image-to-pdf.html")


@app.route("/image-to-pdf/process", methods=["POST"])
def process_image_to_pdf():

    uploaded_files = request.files.getlist("files")

    if not uploaded_files or not uploaded_files[0].filename:
        return jsonify({"error": "Please select at least one image."}), 400

    images = []

    try:
        for file in uploaded_files:

            if not file.filename:
                return (
                    jsonify({"error": "One or more files are missing a filename"}),
                    400,
                )

            if not file.filename.lower().endswith((".jpg", ".jpeg", ".png")):
                return (
                    jsonify({"error": f"{file.filename} is not a supported image."}),
                    400,
                )

            with Image.open(file) as image:

                if image.format not in ("JPEG", "PNG"):
                    return (
                        jsonify(
                            {
                                "error": f"{file.filename} is not a valid JPG or PNG image."
                            }
                        ),
                        400,
                    )

                image.load()
                images.append(image.convert("RGB"))

        output = BytesIO()

        images[0].save(output, format="PDF", save_all=True, append_images=images[1:])

        output.seek(0)

        return send_file(
            output,
            mimetype="application/pdf",
            as_attachment=True,
            download_name="converted_images.pdf",
        )

    except Exception:
        return (
            jsonify(
                {
                    "error": "Unable to convert these images. Please check your files and try again."
                }
            ),
            400,
        )

    finally:
        for image in images:
            image.close()


if __name__ == "__main__":
    app.run(debug=True)
