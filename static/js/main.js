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

if (
    rotateInput &&
    rotateFileInfo &&
    rotateFileName &&
    rotatePageCount &&
    rotateOptions &&
    rotateButton &&
    rotateStatus &&
    uploadArea
) {
    let selectedRotateFile = null;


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
}
