from flask import Flask, render_template, request, jsonify, send_file
from pypdf import PdfWriter, PdfReader
from io import BytesIO
from werkzeug.exceptions import RequestEntityTooLarge

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024

@app.errorhandler(RequestEntityTooLarge)
def handle_file_too_large(error):
    return jsonify({
        "error": "The total upload size exceedes the 50 MB limit."
    }), 400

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
        return jsonify({
            "error": "Something went wrong while merging the PDFs. Please try again."
        }), 500

    
    return send_file(
        output,
        mimetype="application/pdf",
        as_attachment=True,
        download_name="merged.pdf",
    )


@app.route("/split")
def split():
    return render_template("tools/split.html")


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
