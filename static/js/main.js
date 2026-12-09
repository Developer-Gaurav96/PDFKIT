const themeToggle = document.getElementById("theme-toggle");
const themeIcon = document.getElementById("theme-icon");
const savedTheme = localStorage.getItem("pdfkit-theme");
const uploadArea = document.querySelector(".upload-area");

const systemPrefersLight = window.matchMedia(
    "(prefers-color-scheme: light)"
).matches;

const initialTheme = savedTheme || (
    systemPrefersLight ? "light" : "dark"
);


function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    themeIcon.src = theme === "dark"
        ? "/static/images/sun.svg"
        : "/static/images/moon.svg";

}

applyTheme(initialTheme);

themeToggle.addEventListener("click", () => {
    const currentTheme = document.documentElement.getAttribute("data-theme");
    const newTheme = currentTheme === "dark" ? "light" : "dark";

    applyTheme(newTheme);
    localStorage.setItem("pdfkit-theme", newTheme);
});


const pdfInput = document.getElementById("pdf-files");
const fileList = document.getElementById("file-list");
const mergeButton = document.getElementById("merge-button");
const fileSection = document.getElementById("file-section");
const fileCount = document.getElementById("file-count");

if (pdfInput && fileList && mergeButton && fileSection && fileCount && uploadArea) {
    let selectedFiles = [];

    function formatFileSize(bytes) {

        if (bytes < 1024 * 1024) {
            return (bytes / 1024).toFixed(1) + " KB";
        }

        return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    }

    function renderFiles() {
        fileList.innerHTML = "";

        selectedFiles.forEach((file, index) => {

            const fileItem = document.createElement("div");
            fileItem.className = "file-item";

            const fileIcon = document.createElement("div");
            fileIcon.className = "file-item-icon";

            const fileIconImage = document.createElement("img");
            fileIconImage.src = "/static/images/file-pdf.svg";
            fileIconImage.alt = "";

            fileIcon.appendChild(fileIconImage);

            const fileInfo = document.createElement("div");
            fileInfo.className = "file-item-info";

            const fileName = document.createElement("p");
            fileName.className = "file-item-name";
            fileName.textContent = file.name;

            const fileSize = document.createElement("span");
            fileSize.className = "file-item-size";
            fileSize.textContent = formatFileSize(file.size);

            fileInfo.append(fileName, fileSize);

            const fileActions = document.createElement("div");
            fileActions.className = "file-item-actions";


            // Move file up
            const moveUp = document.createElement("button");
            moveUp.type = "button";
            moveUp.className = "file-action-button";
            moveUp.disabled = index === 0;
            moveUp.setAttribute("aria-label", "Move file up");

            const moveUpIcon = document.createElement("img");
            moveUpIcon.src = "/static/images/arrow-up.svg";
            moveUpIcon.alt = "";

            moveUp.appendChild(moveUpIcon);

            moveUp.addEventListener("click", () => {

                [selectedFiles[index - 1], selectedFiles[index]] =
                    [selectedFiles[index], selectedFiles[index - 1]];

                renderFiles();
            });


            // Move file down
            const moveDown = document.createElement("button");
            moveDown.type = "button";
            moveDown.className = "file-action-button";
            moveDown.disabled = index === selectedFiles.length - 1;
            moveDown.setAttribute("aria-label", "Move file down");

            const moveDownIcon = document.createElement("img");
            moveDownIcon.src = "/static/images/arrow-down.svg";
            moveDownIcon.alt = "";

            moveDown.appendChild(moveDownIcon);

            moveDown.addEventListener("click", () => {

                [selectedFiles[index], selectedFiles[index + 1]] =
                    [selectedFiles[index + 1], selectedFiles[index]];

                renderFiles();
            });


            // Remove file
            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "file-action-button remove-file-button";
            removeButton.setAttribute("aria-label", "Remove file");

            const removeIcon = document.createElement("img");
            removeIcon.src = "/static/images/trash.svg";
            removeIcon.alt = "";

            removeButton.appendChild(removeIcon);

            removeButton.addEventListener("click", () => {

                selectedFiles.splice(index, 1);
                renderFiles();

            });

            fileActions.append(moveUp, moveDown, removeButton);

            fileItem.append(fileIcon, fileInfo, fileActions);

            fileList.appendChild(fileItem);

        });

        const totalFiles = selectedFiles.length;

        fileSection.hidden = totalFiles === 0;

        fileCount.textContent =
            `${totalFiles} ${totalFiles === 1 ? "file" : "files"}`;

        mergeButton.disabled = totalFiles < 2;
    }


    function addFiles(files) {
        Array.from(files).forEach(file => {
            const isPDF =
                file.type === "application/pdf" ||
                file.name.toLowerCase().endsWith(".pdf");

            const alreadySelected = selectedFiles.some(
                selectedFile =>
                    selectedFile.name === file.name &&
                    selectedFile.size === file.size &&
                    selectedFile.lastModified === file.lastModified
            );

            if (isPDF && !alreadySelected) {
                selectedFiles.push(file);
            }
        });

        renderFiles();
    }



    pdfInput.addEventListener("change", () => {
        addFiles(pdfInput.files);
        pdfInput.value = "";
    });



    let dragCounter = 0;

    uploadArea.addEventListener("dragenter", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) {
            return;
        }

        dragCounter++;
        uploadArea.classList.add("drag-over");
    });

    uploadArea.addEventListener("dragover", event => {
        event.preventDefault();

        if (event.dataTransfer.types.includes("Files")) {
            event.dataTransfer.dropEffect = "copy";
        }
    });

    uploadArea.addEventListener("dragleave", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) {
            return;
        }

        dragCounter--;

        if (dragCounter <= 0) {
            dragCounter = 0;
            uploadArea.classList.remove("drag-over");
        }
    });

    uploadArea.addEventListener("drop", event => {
        event.preventDefault();

        dragCounter = 0;
        uploadArea.classList.remove("drag-over");

        addFiles(event.dataTransfer.files);
    });



    renderFiles();

    pdfInput.value = "";



    mergeButton.addEventListener("click", async () => {

        const formData = new FormData();

        selectedFiles.forEach(file => {
            formData.append("files", file);
        });

        try {
            const response = await fetch("/merge", {
                method: "POST",
                body: formData
            });

            if (!response.ok) {
                const result = await response.json();
                alert(result.error || "Something went wrong.");
                return;
            }

            const pdfBlob = await response.blob();
            const downloadUrl = URL.createObjectURL(pdfBlob);

            const downloadLink = document.createElement("a");
            downloadLink.href = downloadUrl;
            downloadLink.download = "merged.pdf";
            downloadLink.click();
            downloadLink.remove();

            setTimeout(() => {
                URL.revokeObjectURL(downloadUrl);
            }, 1000);

        } catch (error) {
            alert("Unable to merge PDFs. Please try again.");
        }

    });

}


// Split PDF

const splitInput = document.getElementById("pdf-file");
const splitFileInfo = document.getElementById("split-file-info");
const splitFileName = document.getElementById("split-file-name");
const splitPageCount = document.getElementById("split-page-count");
const splitOptions = document.getElementById("split-options");
const splitButton = document.getElementById("split-button");
const rangeInputSection = document.getElementById("range-input-section");
const pageRangesInput = document.getElementById("page-ranges");

if (
    splitInput &&
    splitFileInfo &&
    splitFileName &&
    splitPageCount &&
    splitOptions &&
    splitButton &&
    rangeInputSection &&
    pageRangesInput &&
    uploadArea
) {
    let selectedSplitFile = null;

    // Check the selected PDF
    async function checkSplitFile(file) {
        if (!file) return;

        selectedSplitFile = null;
        splitFileInfo.hidden = true;
        splitOptions.hidden = true;
        splitButton.disabled = true;

        const formData = new FormData();
        formData.append("file", file);

        try {
            const response = await fetch("/split", {
                method: "POST",
                body: formData
            });

            const result = await response.json();

            if (!response.ok) {
                alert(result.error || "Unable to read this PDF.");
                return;
            }

            selectedSplitFile = file;
            splitFileName.textContent = result.filename;
            splitPageCount.textContent = `${result.page_count} pages`;

            splitFileInfo.hidden = false;
            splitOptions.hidden = false;
            splitButton.disabled = false;

        } catch (error) {
            alert("Unable to read this PDF. Please try again.");

        } finally {
            splitInput.value = "";
        }
    }

    splitInput.addEventListener("change", () => {
        checkSplitFile(splitInput.files[0]);
    });

    // Drag and drop support
    let splitDragCounter = 0;

    uploadArea.addEventListener("dragenter", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) {
            return;
        }

        splitDragCounter++;
        uploadArea.classList.add("drag-over");
    });

    uploadArea.addEventListener("dragover", event => {
        event.preventDefault();

        if (event.dataTransfer.types.includes("Files")) {
            event.dataTransfer.dropEffect = "copy";
        }
    });

    uploadArea.addEventListener("dragleave", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) {
            return;
        }

        splitDragCounter--;

        if (splitDragCounter <= 0) {
            splitDragCounter = 0;
            uploadArea.classList.remove("drag-over");
        }
    });

    uploadArea.addEventListener("drop", event => {
        event.preventDefault();

        splitDragCounter = 0;
        uploadArea.classList.remove("drag-over");

        const files = event.dataTransfer.files;

        if (files.length > 1) {
            alert("Please drop only one PDF file.");
            return;
        }

        checkSplitFile(files[0]);
    });

    // Show or hide the page range input
    const splitModes = document.querySelectorAll(
        'input[name="split-mode"]'
    );

    splitModes.forEach(mode => {
        mode.addEventListener("change", () => {
            rangeInputSection.hidden = mode.value !== "ranges";
        });
    });

    // Split the PDF and download the ZIP
    splitButton.addEventListener("click", async () => {
        if (!selectedSplitFile) return;

        const selectedMode = document.querySelector(
            'input[name="split-mode"]:checked'
        );

        if (!selectedMode) {
            alert("Please select a splitting mode.");
            return;
        }

        const formData = new FormData();

        formData.append("file", selectedSplitFile);
        formData.append("mode", selectedMode.value);
        formData.append("ranges", pageRangesInput.value);

        splitButton.disabled = true;
        splitButton.textContent = "Splitting...";

        try {
            const response = await fetch("/split/process", {
                method: "POST",
                body: formData
            });

            if (!response.ok) {
                const result = await response.json();
                alert(result.error || "Unable to split this PDF.");
                return;
            }

            const zipBlob = await response.blob();
            const downloadUrl = URL.createObjectURL(zipBlob);

            const downloadLink = document.createElement("a");
            downloadLink.href = downloadUrl;
            downloadLink.download = "split_pdfs.zip";
            downloadLink.click();
            downloadLink.remove();

            setTimeout(() => {
                URL.revokeObjectURL(downloadUrl);
            }, 1000);

        } catch (error) {
            alert("Unable to split this PDF. Please try again.");

        } finally {
            splitButton.disabled = false;
            splitButton.textContent = "Split PDF";
        }
    });
}


// Rotate PDF

const rotateInput = document.getElementById("rotate-file");
const rotateFileInfo = document.getElementById("rotate-file-info");
const rotateFileName = document.getElementById("rotate-file-name");
const rotatePageCount = document.getElementById("rotate-page-count");
const rotateOptions = document.getElementById("rotate-options");
const rotateButton = document.getElementById("rotate-button");
const rotateStatus = document.getElementById("rotate-status");
const rotatePageList = document.getElementById("rotate-page-list");
const rotateAllPages = document.getElementById("rotate-all-pages");

if (
    rotateInput &&
    rotateFileInfo &&
    rotateFileName &&
    rotatePageCount &&
    rotateOptions &&
    rotateButton &&
    rotateStatus &&
    rotatePageList &&
    rotateAllPages &&
    uploadArea
) {
    let selectedRotateFile = null;

    // Create a rotation selector for each page

    function renderRotatePages(pageCount) {
        rotatePageList.innerHTML = "";
        rotateAllPages.value = "0";

        for (let page = 1; page <= pageCount; page++) {
            const pageItem = document.createElement("div");
            pageItem.className = "rotate-page-item";

            const pageLabel = document.createElement("label");
            pageLabel.textContent = `Page ${page}`;
            pageLabel.setAttribute("for", `rotate-page-${page}`);

            const pageSelect = document.createElement("select");
            pageSelect.id = `rotate-page-${page}`;
            pageSelect.className = "rotate-page-select";

            const options = [
                { value: "0", label: "No rotation" },
                { value: "90", label: "90° clockwise" },
                { value: "180", label: "180°" },
                { value: "270", label: "270° clockwise" }
            ];

            options.forEach(option => {
                const optionElement = document.createElement("option");
                optionElement.value = option.value;
                optionElement.textContent = option.label;
                pageSelect.appendChild(optionElement);
            });

            pageItem.append(pageLabel, pageSelect);
            pageSelect.addEventListener("change", () => {
                rotateAllPages.value = "custom";
            });
            rotatePageList.appendChild(pageItem);
        }
    }

    rotateAllPages.addEventListener("change", () => {
        const rotation = rotateAllPages.value;
        const pageSelects = rotatePageList.querySelectorAll("select");

        pageSelects.forEach(pageSelect => {
            pageSelect.value = rotation;
        });
    });

    async function checkRotateFile(file) {
        if (!file) return;

        selectedRotateFile = null;
        rotateFileInfo.hidden = true;
        rotateOptions.hidden = true;
        rotateStatus.textContent = "";

        if (!file.name.toLowerCase().endsWith(".pdf")) {
            rotateStatus.textContent = "Please select a PDF file.";
            rotateInput.value = "";
            return;
        }

        const formData = new FormData();
        formData.append("file", file);

        rotateStatus.textContent = "Reading PDF...";

        try {
            const response = await fetch("/rotate", {
                method: "POST",
                body: formData
            });

            const result = await response.json();

            if (!response.ok) {
                rotateStatus.textContent =
                    result.error || "Unable to read this PDF.";
                return;
            }

            selectedRotateFile = file;

            rotateFileName.textContent = result.filename;
            renderRotatePages(result.page_count);
            rotatePageCount.textContent =
                `${result.page_count} pages`;

            rotateFileInfo.hidden = false;
            rotateOptions.hidden = false;
            rotateStatus.textContent = "";

        } catch (error) {
            rotateStatus.textContent =
                "Unable to read this PDF. Please try again.";

        } finally {
            rotateInput.value = "";
        }
    }


    uploadArea.addEventListener("click", event => {
        if (event.target !== rotateInput) {
            rotateInput.click();
        }
    });

    rotateInput.addEventListener("change", () => {
        checkRotateFile(rotateInput.files[0]);
    });


    let rotateDragCounter = 0;

    uploadArea.addEventListener("dragenter", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) {
            return;
        }

        rotateDragCounter++;
        uploadArea.classList.add("drag-over");
    });

    uploadArea.addEventListener("dragover", event => {
        event.preventDefault();

        if (event.dataTransfer.types.includes("Files")) {
            event.dataTransfer.dropEffect = "copy";
        }
    });

    uploadArea.addEventListener("dragleave", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) {
            return;
        }

        rotateDragCounter--;

        if (rotateDragCounter <= 0) {
            rotateDragCounter = 0;
            uploadArea.classList.remove("drag-over");
        }
    });

    uploadArea.addEventListener("drop", event => {
        event.preventDefault();

        rotateDragCounter = 0;
        uploadArea.classList.remove("drag-over");

        const files = event.dataTransfer.files;

        if (files.length > 1) {
            rotateStatus.textContent =
                "Please drop only one PDF file.";
            return;
        }

        checkRotateFile(files[0]);
    });

    // rotate the pdf

    rotateButton.addEventListener("click", async () => {
        if (!selectedRotateFile) {
            rotateStatus.textContent = "Please select a PDF file.";
            return;
        }

        const rotations = {};
        const pageSelects = rotatePageList.querySelectorAll("select");

        pageSelects.forEach((pageSelect, index) => {
            const angle = Number(pageSelect.value);

            if (angle !== 0) {
                rotations[index + 1] = angle;
            }
        });

        if (Object.keys(rotations).length === 0) {
            rotateStatus.textContent =
                "Please select at least one page to rotate.";
            return;
        }

        const formData = new FormData();

        formData.append("file", selectedRotateFile);
        formData.append("rotations", JSON.stringify(rotations));

        rotateButton.disabled = true;
        rotateButton.textContent = "Rotating...";
        rotateStatus.textContent = "Rotating your PDF...";

        try {
            const response = await fetch("/rotate/process", {
                method: "POST",
                body: formData
            });

            if (!response.ok) {
                const result = await response.json();
                rotateStatus.textContent =
                    result.error || "Unable to rotate this PDF.";
                return;
            }

            const pdfBlob = await response.blob();
            const downloadUrl = URL.createObjectURL(pdfBlob);

            const downloadLink = document.createElement("a");
            downloadLink.href = downloadUrl;
            downloadLink.download =
                selectedRotateFile.name.replace(/\.pdf$/i, "") +
                "_rotated.pdf";

            document.body.appendChild(downloadLink);
            downloadLink.click();
            downloadLink.remove();

            setTimeout(() => {
                URL.revokeObjectURL(downloadUrl);
            }, 1000);

            rotateStatus.textContent = "PDF rotated successfully.";

        } catch (error) {
            rotateStatus.textContent =
                "Something went wrong. Please try again.";
        } finally {
            rotateButton.disabled = false;
            rotateButton.textContent = "Rotate PDF";
        }
    });
}

const extractInput = document.getElementById("extract-file");
const extractUploadArea = document.getElementById("extract-upload-area");
const extractFileInfo = document.getElementById("extract-file-info");
const extractFileName = document.getElementById("extract-file-name");
const extractPageCount = document.getElementById("extract-page-count");
const extractOptions = document.getElementById("extract-options");
const extractPages = document.getElementById("extract-pages");
const extractButton = document.getElementById("extract-button");
const extractStatus = document.getElementById("extract-status");

if (
    extractInput &&
    extractUploadArea &&
    extractFileInfo &&
    extractFileName &&
    extractPageCount &&
    extractOptions &&
    extractPages &&
    extractButton &&
    extractStatus
) {
    let selectedExtractFile = null;

    async function checkExtractFile(file) {
        if (!file) return;

        extractInput.value = "";

        selectedExtractFile = null;
        extractFileInfo.hidden = true;
        extractOptions.hidden = true;
        extractPages.value = "";
        extractStatus.textContent = "";

        if (!file.name.toLowerCase().endsWith(".pdf")) {
            extractStatus.textContent = "Please select a PDF file.";
            return;
        }

        const formData = new FormData();
        formData.append("file", file);

        extractStatus.textContent = "Reading PDF...";

        try {
            const response = await fetch("/extract", {
                method: "POST",
                body: formData
            });

            const result = await response.json();

            if (!response.ok) {
                extractStatus.textContent =
                    result.error || "Unable to read this PDF.";
                return;
            }

            selectedExtractFile = file;
            extractFileName.textContent = result.filename;
            extractPageCount.textContent = `${result.page_count} pages`;

            extractFileInfo.hidden = false;
            extractOptions.hidden = false;
            extractStatus.textContent = "";
        } catch (error) {
            extractStatus.textContent =
                "Unable to read this PDF. Please try again.";
        } finally {
            extractInput.value = "";
        }

    }

    extractUploadArea.addEventListener("click", event => {
        if (event.target !== extractInput) {
            extractInput.click();
        }
    });

    extractInput.addEventListener("change", () => {
        checkExtractFile(extractInput.files[0]);
    });


    let extractDragCounter = 0;

    extractUploadArea.addEventListener("dragenter", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) return;

        extractDragCounter++;
        extractUploadArea.classList.add("drag-over");

    });

    extractUploadArea.addEventListener("dragover", event => {
        event.preventDefault();

        if (event.dataTransfer.types.includes("Files")) {
            event.dataTransfer.dropEffect = "copy";
        }

    });


    extractUploadArea.addEventListener("dragleave", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) return;

        extractDragCounter--;

        if (extractDragCounter <= 0) {
            extractDragCounter = 0;
            extractUploadArea.classList.remove("drag-over");
        }
    });

    extractUploadArea.addEventListener("drop", event => {
        event.preventDefault();

        extractDragCounter = 0;
        extractUploadArea.classList.remove("drag-over");

        const files = event.dataTransfer.files;

        if (files.length > 1) {
            extractStatus.textContent = "Please drop only one PDF file.";
            return;
        }

        checkExtractFile(files[0]);
    });

    extractButton.addEventListener("click", async () => {
        if (!selectedExtractFile) {
            extractStatus.textContent = "Please select a PDF file.";
            return;
        }

        const pages = extractPages.value.trim();

        if (!pages) {
            extractStatus.textContent = "Please enter the page to extract.";
            return;
        }

        const formData = new FormData();
        formData.append("file", selectedExtractFile);
        formData.append("pages", pages);

        extractButton.disabled = true;
        extractButton.textContent = "Extracting...";
        extractStatus.textContent = "Extracting your pages...";

        try {
            const response = await fetch("/extract/process", {
                method: "POST",
                body: formData
            });

            if (!response.ok) {
                const result = await response.json();

                extractStatus.textContent =
                    result.error || "Unable to extract these pages.";
                return;
            }

            const pdfBlob = await response.blob();
            const downloadUrl = URL.createObjectURL(pdfBlob);
            const downloadLink = document.createElement("a");

            downloadLink.href = downloadUrl;
            downloadLink.download =
                selectedExtractFile.name.replace(/\.pdf$/i, "") +
                "_extracted.pdf";

            document.body.appendChild(downloadLink);
            downloadLink.click();
            downloadLink.remove();

            setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);

            extractStatus.textContent = "Pages extracted successfully";

        } catch (error) {
            extractStatus.textContent =
                "Something went wrong. Please try again.";
        } finally {
            extractButton.disabled = false;
            extractButton.textContent = "Extract Pages";
        }
    });
}


// Image to PDF

const imageInput = document.getElementById("image-files");
const imageFileList = document.getElementById("image-file-list");
const convertButton = document.getElementById("convert-button");
const imageStatus = document.getElementById("image-status");

if (imageInput && imageFileList && convertButton && imageStatus && uploadArea) {

    let selectedImages = [];

    function formatImageSize(bytes) {
        if (bytes < 1024 * 1024) {
            return (bytes / 1024).toFixed(1) + " KB";
        }

        return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    }

    // Display selected images
    function renderImages() {
        imageFileList.innerHTML = "";

        selectedImages.forEach((file, index) => {

            const fileItem = document.createElement("div");
            fileItem.className = "file-item";

            const fileIcon = document.createElement("div");
            fileIcon.className = "file-item-icon";

            const iconImage = document.createElement("img");
            iconImage.src = "/static/images/image-to-pdf.svg";
            iconImage.alt = "";

            fileIcon.appendChild(iconImage);

            const fileInfo = document.createElement("div");
            fileInfo.className = "file-item-info";

            const fileName = document.createElement("p");
            fileName.className = "file-item-name";
            fileName.textContent = file.name;

            const fileSize = document.createElement("span");
            fileSize.className = "file-item-size";
            fileSize.textContent = formatImageSize(file.size);

            fileInfo.append(fileName, fileSize);

            const fileActions = document.createElement("div");
            fileActions.className = "file-item-actions";

            // Move image up
            const moveUp = document.createElement("button");
            moveUp.type = "button";
            moveUp.className = "file-action-button";
            moveUp.disabled = index === 0;
            moveUp.setAttribute("aria-label", "Move image up");

            const upIcon = document.createElement("img");
            upIcon.src = "/static/images/arrow-up.svg";
            upIcon.alt = "";

            moveUp.appendChild(upIcon);

            moveUp.addEventListener("click", () => {
                [selectedImages[index - 1], selectedImages[index]] =
                    [selectedImages[index], selectedImages[index - 1]];

                renderImages();
            });

            // Move image down
            const moveDown = document.createElement("button");
            moveDown.type = "button";
            moveDown.className = "file-action-button";
            moveDown.disabled = index === selectedImages.length - 1;
            moveDown.setAttribute("aria-label", "Move image down");

            const downIcon = document.createElement("img");
            downIcon.src = "/static/images/arrow-down.svg";
            downIcon.alt = "";

            moveDown.appendChild(downIcon);

            moveDown.addEventListener("click", () => {
                [selectedImages[index], selectedImages[index + 1]] =
                    [selectedImages[index + 1], selectedImages[index]];

                renderImages();
            });

            // Remove image
            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "file-action-button remove-file-button";
            removeButton.setAttribute("aria-label", "Remove image");

            const removeIcon = document.createElement("img");
            removeIcon.src = "/static/images/trash.svg";
            removeIcon.alt = "";

            removeButton.appendChild(removeIcon);

            removeButton.addEventListener("click", () => {
                selectedImages.splice(index, 1);
                renderImages();
            });

            fileActions.append(moveUp, moveDown, removeButton);
            fileItem.append(fileIcon, fileInfo, fileActions);

            imageFileList.appendChild(fileItem);
        });

        imageFileList.hidden = selectedImages.length === 0;
        convertButton.disabled = selectedImages.length === 0;
    }

    // Add selected images
    function addImages(files) {
        let invalidFiles = false;

        Array.from(files).forEach(file => {

            const isImage = /\.(jpg|jpeg|png)$/i.test(file.name);

            const alreadySelected = selectedImages.some(
                selectedFile =>
                    selectedFile.name === file.name &&
                    selectedFile.size === file.size &&
                    selectedFile.lastModified === file.lastModified
            );

            if (isImage && !alreadySelected) {
                selectedImages.push(file);
            } else if (!isImage) {
                invalidFiles = true;
            }
        });

        imageStatus.textContent = invalidFiles
            ? "Only JPG and PNG images are supported."
            : "";

        renderImages();
    }

    // File picker
    imageInput.addEventListener("change", () => {
        addImages(imageInput.files);
        imageInput.value = "";
    });

    // Drag and drop
    let imageDragCounter = 0;

    uploadArea.addEventListener("dragenter", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) {
            return;
        }

        imageDragCounter++;
        uploadArea.classList.add("drag-over");
    });

    uploadArea.addEventListener("dragover", event => {
        event.preventDefault();

        if (event.dataTransfer.types.includes("Files")) {
            event.dataTransfer.dropEffect = "copy";
        }
    });

    uploadArea.addEventListener("dragleave", event => {
        event.preventDefault();

        if (!Array.from(event.dataTransfer.types).includes("Files")) {
            return;
        }

        imageDragCounter--;

        if (imageDragCounter <= 0) {
            imageDragCounter = 0;
            uploadArea.classList.remove("drag-over");
        }
    });

    uploadArea.addEventListener("drop", event => {
        event.preventDefault();

        imageDragCounter = 0;
        uploadArea.classList.remove("drag-over");

        addImages(event.dataTransfer.files);
    });

    renderImages();

    convertButton.addEventListener("click", async () => {
        
        if(selectedImages.length === 0){
            imageStatus.textContent = "Please select at least one image.";
            return;
        }

        const formData = new FormData();

        selectedImages.forEach(file => {
            formData.append("files", file);
        });

        convertButton.disabled = true;
        convertButton.textContent = "Converting...";
        imageStatus.textContent = "Converting your images...";

        try{
            const response = await fetch("/image-to-pdf/process", {
                method: "POST",
                body: formData
            });

            if (!response.ok){
                const result = await response.json();

                imageStatus.textContent = 
                    result.error || "Unable to convert these images.";
                return;
            }

            const pdfBlob = await response.blob();
            const downloadUrl = URL.createObjectURL(pdfBlob);

            const downloadLink = document.createElement("a");
            downloadLink.href = downloadUrl;
            downloadLink.download = "converted_images.pdf";

            document.body.appendChild(downloadLink);
            downloadLink.click();
            downloadLink.remove();

            setTimeout(() => {
                URL.revokeObjectURL(downloadUrl);
            }, 1000);

            imageStatus.textContent = "PDF created successfully.";

        } catch (error) {
            imageStatus.textContent = 
                "Unable to convert images. Please try again.";
        } finally {
            convertButton.disabled = selectedImages.length === 0;
            convertButton.textContent = "Convert to PDF";
        }

    });
}
