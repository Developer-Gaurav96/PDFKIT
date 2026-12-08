from flask import Flask, render_template, request, jsonify, send_file
from pypdf import PdfWriter, PdfReader
from io import BytesIO
from werkzeug.exceptions import RequestEntityTooLarge
import zipfile
from werkzeug.utils import secure_filename

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024


@app.errorhandler(RequestEntityTooLarge)
def handle_file_too_large(error):
    return jsonify({"error": "The total upload size exceeds the 50 MB limit."}), 413


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/merge", methods=["GET", "POST"])
def merge():

    if request.method == "GET":
        return render_template("tools/merge.html")

    uploaded_files = request.files.getlist("files")

    if len(uploaded_files) < 2:
        return jsonify({"error": "Please select at least two PDF files."}), 400

    writer = PdfWriter()

    for file in uploaded_files:

        if not file.filename:
            return jsonify({"error": "One or more files are missing a filename."}), 400

        if not file.filename.lower().endswith(".pdf"):
            return jsonify({"error": f"{file.filename} is not a PDF file."}), 400

        try:
            reader = PdfReader(file)

            if reader.is_encrypted:
                return (
                    jsonify({"error": f"{file.filename} is password-protected."}),
                    400,
                )

            if len(reader.pages) == 0:
                return jsonify({"error": f"{file.filename} contains no pages."}), 400

            writer.append(reader)

        except Exception:
            return jsonify({"error": f"{file.filename} is not a valid PDF."}), 400

    output = BytesIO()

    try:
        writer.write(output)
        output.seek(0)
    except Exception:
        return (
            jsonify(
                {
                    "error": "Something went wrong while merging the PDFs. Please try again."
                }
            ),
            500,
        )

    return send_file(
        output,
        mimetype="application/pdf",
        as_attachment=True,
        download_name="merged.pdf",
    )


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


@app.route("/rotate")
def rotate():
    return render_template("tools/rotate.html")


@app.route("/extract")
def extract():
    return render_template("tools/extract.html")


@app.route("/image-to-pdf")
def image_to_pdf():
    return render_template("tools/image-to-pdf.html")


if __name__ == "__main__":
    app.run(debug=True)
