const themeToggle = document.getElementById("theme-toggle");
const themeIcon = document.getElementById("theme-icon");
const savedTheme = localStorage.getItem("pdfkit-theme");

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

if (pdfInput && fileList && mergeButton && fileSection && fileCount) {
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


    pdfInput.addEventListener("change", () => {

        const newFiles = Array.from(pdfInput.files);

        newFiles.forEach(file => {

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

        pdfInput.value = "";

    });
}