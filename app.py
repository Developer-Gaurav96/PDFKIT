from flask import Flask, render_template

app = Flask(__name__)


@app.route("/")
def home():
    return render_template("index.html")

@app.route("/merge")
def merge():
    return render_template("tools/merge.html")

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