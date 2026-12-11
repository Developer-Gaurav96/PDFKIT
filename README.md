# PDFKIT

This application allows for the combination, splitting and rotation of PDFs. Pages can also be extracted. It can even convert images to a PDF.

I aimed to create a visually appealing and user friendly application with effective functionality. I wished to explore how Python and Flask can be applied so that files can be manipulated and then displayed on a web application.

## Application preview

[![PDFKIT preview](assets/pdfkit_preview.png)](assets/pdfkit_preview.png)

## How I created my application

Python was used as the application backend. HTML, CSS and JavaScript were then used to create the web application.

- [Flask](https://github.com/pallets/flask) – to handle web interactions, file uploading and allow control of the web application.
- HTML – to structure web pages and to design the web interfaces for each of the PDF application options.
- CSS – to style my application and to make web pages responsive.
- JavaScript – to allow for file selection, drag and drop functionality, and to enable interactivity. IndexedDB was also integrated within JavaScript to allow browsers to save application and file information.
- [pypdf](https://github.com/py-pdf/pypdf) – to combine, split and rotate PDFs and also to extract pages.
- [Pillow](https://github.com/python-pillow/Pillow) – to open and manipulate images and convert them to PDF pages.
- [Werkzeug](https://github.com/pallets/werkzeug) – to safely evaluate file names for uploading.
- [Gunicorn](https://github.com/benoitc/gunicorn) – to provide a WSGI server for hosting.

## Application functionality

- Combine – combine multiple PDFs and arrange them in a chosen order.
- Split – either save individual pages from a PDF or split a PDF at user-specified pages.
- Rotate – rotate selected pages or a full PDF by 90°, 180° or 270°.
- Extract pages – save a PDF comprising of user-specified pages or a group of pages.
- Convert image(s) to PDF – convert a selection of JPG, JPEG and/or PNG images to a PDF.
- Allow for files to be dragged and dropped in designated areas for uploading.
- Enable users to organise and remove files (where appropriate).
- Provide for downloading of correctly formatted files.
- Enable users to toggle between dark and light themes and to specify their preferred theme.
- Utilise IndexedDB within a browser so that users can save files and application information. This enables continued access to this data even if a web page is refreshed.
- Validate files so that only appropriate ones can be uploaded. Investigate and resolve issues relating to inappropriate or unsuitable files.
- Limit file sizes to 50MB.

## Want to give it a go?

Access the application online at: [Open PDFKIT](https://pdfkit-zq1v.onrender.com/)

Alternatively, you can run the application locally by following the instructions below.

To do this, you must first install Python 3 and pip on your computer.

### 1. Clone the repo

```bash
git clone https://github.com/Developer-Gaurav96/PDFKIT.git

cd PDFKIT
```

### 2. Create a virtual environment

```bash
python -m venv .venv
```

### 3. Switch on the virtual environment

Linux and macOS:

```bash
source .venv/bin/activate
```

Windows:

```powershell
.venv\Scripts\activate
```

### 4. Install the required libraries

```bash
pip install -r requirements.txt
```

### 5. Launch PDFKIT

```bash
python app.py
```

Finally, type the following URL into your preferred web browser:

```text
http://127.0.0.1:5000
```

## What I learnt

During this project I explored how Flask handles file uploads. I also looked into how Python libraries can be applied to manipulate PDF and image files.

I examined how pypdf can be used to combine, extract and rotate PDF pages. I also researched how Pillow can be used to manipulate images and convert these to PDF pages.

As mentioned above, I utilised JavaScript to create interactive web application features. This encompassed file selection, drag and drop and organisation. IndexedDB was also integrated within JavaScript so that browsers could save details of files and application information. Consequently, this data would still be accessible even if a web page was refreshed.

In addition, I developed my skills in creating responsive websites. I also strengthened my understanding of CSS variables and of dark and light themes. Moreover, I reinforced my knowledge on file validation and associated error handling.

Ensuring that all of my application’s PDF options worked and behaved consistently was a particularly interesting element of this project. Simultaneously, I had to continue to design a straightforward and user-friendly web application. By progressively developing my application I was able to recognise how web application back and front-ends operate and understand how different parts of a web application can be integrated.

## AI Information

During my application development I consulted ChatGPT to deepen my knowledge about new areas. I also used this tool to investigate and evaluate approaches to include different application features.

I used the information I obtained from ChatGPT and then evaluated and adapted recommendations. I subsequently used these within my application. Throughout my application development I solved problems and considered what elements should and should not feature within my application. Design was also something that I reflected upon.

Learning... and creating! :D
