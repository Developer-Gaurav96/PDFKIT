const themeToggle = document.getElementById("theme-toggle");
const themeIcon = document.getElementById("theme-icon");
const savedTheme = localStorage.getItem("pdfkit-theme");
const uploadArea = document.querySelector(".upload-area");


// Browser storage for PDFKIT. Each tab gets its own saved workspace.
const databaseName = "pdfkit-storage";
const databaseVersion = 2;

let tabSessionId = sessionStorage.getItem("pdfkit-tab-session");
if (!tabSessionId) {
    tabSessionId = crypto.randomUUID();
    sessionStorage.setItem("pdfkit-tab-session", tabSessionId);
}

function openDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(databaseName, databaseVersion);

        request.onupgradeneeded = () => {
            const database = request.result;

            if (database.objectStoreNames.contains("sessions")) {
                database.deleteObjectStore("sessions");
            }

            database.createObjectStore("sessions", {
                keyPath: "sessionKey"
            });
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function getSessionKey(tool) {
    return `${tabSessionId}:${tool}`;
}

async function saveToolSession(tool, files, settings = {}) {
    const database = await openDatabase();
    const sessionKey = getSessionKey(tool);

    return new Promise((resolve, reject) => {
        const transaction = database.transaction("sessions", "readwrite");
        transaction.objectStore("sessions").put({
            sessionKey,
            tool,
            files: Array.from(files),
            settings
        });

        transaction.oncomplete = () => {
            database.close();
            resolve();
        };
        transaction.onerror = () => {
            database.close();
            reject(transaction.error);
        };
    });
}

async function loadToolSession(tool) {
    const database = await openDatabase();
    const sessionKey = getSessionKey(tool);

    return new Promise((resolve, reject) => {
        const transaction = database.transaction("sessions", "readonly");
        const request = transaction.objectStore("sessions").get(sessionKey);

        request.onsuccess = () => {
            database.close();
            resolve(request.result || null);
        };
        request.onerror = () => {
            database.close();
            reject(request.error);
        };
    });
}

async function clearToolSession(tool) {
    const database = await openDatabase();
    const sessionKey = getSessionKey(tool);

    return new Promise((resolve, reject) => {
        const transaction = database.transaction("sessions", "readwrite");
        transaction.objectStore("sessions").delete(sessionKey);

        transaction.oncomplete = () => {
            database.close();
            resolve();
        };
        transaction.onerror = () => {
            database.close();
            reject(transaction.error);
        };
    });
}

// Show real upload progress for every tool request.
function getProgressElements() {
    let progress = document.getElementById("pdfkit-upload-progress");

    if (!progress) {
        const card = document.querySelector(
            ".merge-card, .split-card, .rotate-card, .extract-card, .image-to-pdf-card"
        );
        if (!card) return null;

        progress = document.createElement("div");
        progress.id = "pdfkit-upload-progress";
        progress.className = "upload-progress";
        progress.setAttribute("role", "status");
        progress.setAttribute("aria-live", "polite");
        progress.hidden = true;
        progress.innerHTML = `
            <div class="upload-progress-heading">
                <span id="upload-progress-message">Uploading...</span>
                <span id="upload-progress-percent">0%</span>
            </div>
            <div class="upload-progress-track" role="progressbar" aria-label="File transfer progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                <div id="upload-progress-fill" class="upload-progress-fill"></div>
            </div>
            <p id="upload-progress-details">0 MB uploaded</p>
        `;
        card.insertBefore(progress, card.firstChild);
    }

    return {
        box: progress,
        message: progress.querySelector("#upload-progress-message"),
        percent: progress.querySelector("#upload-progress-percent"),
        fill: progress.querySelector("#upload-progress-fill"),
        details: progress.querySelector("#upload-progress-details")
    };
}

function updateUploadProgress(state, percent, message, details = "") {
    const elements = getProgressElements();
    if (!elements) return;

    elements.box.hidden = false;
    elements.message.textContent = message;
    elements.percent.textContent = `${percent}%`;
    elements.fill.style.width = `${percent}%`;
    elements.fill.parentElement.setAttribute("aria-valuenow", percent);
    elements.details.textContent = details;
    elements.box.classList.toggle("is-processing", state === "processing");
}

function uploadRequest(url, formData) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", url);
        xhr.responseType = "blob";
        xhr.timeout = 10 * 60 * 1000;

        updateUploadProgress("uploading", 0, "Starting upload...", "Preparing your files");

        xhr.upload.addEventListener("progress", event => {
            if (!event.lengthComputable) return;

            const percent = Math.round((event.loaded / event.total) * 100);
            const uploaded = (event.loaded / (1024 * 1024)).toFixed(1);
            const total = (event.total / (1024 * 1024)).toFixed(1);

            updateUploadProgress(
                "uploading",
                percent,
                percent === 100 ? "Upload sent" : "Uploading...",
                `${uploaded} MB of ${total} MB sent`
            );

            if (percent === 100) {
                updateUploadProgress("processing", 100, "Processing your file...", "Upload complete. Please wait.");
            }
        });

        xhr.addEventListener("progress", event => {
            const isFileResult = url === "/merge" ||
                url.endsWith("/process");

            if (!isFileResult || !event.lengthComputable) return;

            const percent = Math.round((event.loaded / event.total) * 100);
            const received = (event.loaded / (1024 * 1024)).toFixed(1);
            const total = (event.total / (1024 * 1024)).toFixed(1);

            updateUploadProgress(
                "downloading",
                percent,
                "Downloading result...",
                `${received} MB of ${total} MB received`
            );
        });

        xhr.addEventListener("load", () => {
            const response = {
                ok: xhr.status >= 200 && xhr.status < 300,
                status: xhr.status,
                json: async () => {
                    const text = await xhr.response.text();
                    return text ? JSON.parse(text) : {};
                },
                blob: async () => xhr.response
            };

            if (response.ok) {
                updateUploadProgress("done", 100, "Finished", "Your file is ready.");
            } else {
                updateUploadProgress("error", 100, "Request failed", "Please check the error message and try again.");
            }
            resolve(response);
        });

        xhr.addEventListener("error", () => {
            updateUploadProgress("error", 0, "Upload failed", "Check your connection and try again.");
            reject(new Error("Network error"));
        });

        xhr.addEventListener("timeout", () => {
            updateUploadProgress("error", 0, "Request timed out", "Please try again.");
            reject(new Error("Request timed out"));
        });

        xhr.addEventListener("abort", () => {
            updateUploadProgress("error", 0, "Upload cancelled", "Please try again.");
            reject(new Error("Upload cancelled"));
        });

        xhr.send(formData);
    });
}

function addSingleFileRemoveButton(container, onRemove) {
    let button = container.querySelector(".single-file-remove");
    if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "file-action-button remove-file-button single-file-remove";
        button.textContent = "Remove";
        container.appendChild(button);
    }

    button.onclick = onRemove;
}

async function removeTemporaryUpload(uploadId) {
    if (!uploadId) return;
    const formData = new FormData();
    formData.append("upload_id", uploadId);

    try {
        await fetch("/upload/remove", { method: "POST", body: formData });
    } catch (error) {
        console.error("Unable to remove temporary upload:", error);
    }
}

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

// Responsive navigation

const navbar = document.querySelector(".navbar");
const brand = document.querySelector(".brand");
const navLinks = document.querySelector(".nav-links");
const menuToggle = document.getElementById("menu-toggle");
const menuIcon = menuToggle?.querySelector("img");

if (navbar && brand && navLinks && menuToggle && menuIcon) {

    function updateNavigation() {
        navbar.classList.remove("compact-nav");

        const brandWidth = brand.getBoundingClientRect().width;
        const linksWidth = navLinks.scrollWidth;
        const themeWidth = themeToggle.getBoundingClientRect().width;

        const gap = parseFloat(
            getComputedStyle(navbar).columnGap
        ) || 0;

        const requiredWidth =
            brandWidth + linksWidth + themeWidth + gap * 2;

        const availableWidth = navbar.clientWidth;

        const needsMenu = requiredWidth > availableWidth;

        navbar.classList.toggle("compact-nav", needsMenu);

        if (!needsMenu) {
            closeNavigation();
        }
    }

    function closeNavigation() {
        navLinks.classList.remove("show");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Open navigation menu");
        menuIcon.src = "/static/images/menu.svg";
    }

    menuToggle.addEventListener("click", () => {
        const isOpen = navLinks.classList.toggle("show");

        menuToggle.setAttribute("aria-expanded", isOpen);
        menuToggle.setAttribute(
            "aria-label",
            isOpen ? "Close navigation menu" : "Open navigation menu"
        );

        menuIcon.src = isOpen
            ? "/static/images/cross.svg"
            : "/static/images/menu.svg";
    });

    navLinks.querySelectorAll("a").forEach(link => {
        link.addEventListener("click", closeNavigation);
    });

    const navbarObserver = new ResizeObserver(updateNavigation);

    navbarObserver.observe(navbar);
    navbarObserver.observe(brand);
    navbarObserver.observe(navLinks);
    navbarObserver.observe(themeToggle);

    window.addEventListener("load", updateNavigation);

    updateNavigation();
}


const pdfInput = document.getElementById("pdf-files");
const fileList = document.getElementById("file-list");
const mergeButton = document.getElementById("merge-button");
const fileSection = document.getElementById("file-section");
const fileCount = document.getElementById("file-count");

if (pdfInput && fileList && mergeButton && fileSection && fileCount && uploadArea) {
    let selectedFiles = [];

    async function saveMergeSession() {
        try {
            if (selectedFiles.length === 0) {
                await clearToolSession("merge");
                return;
            }

            await saveToolSession("merge", selectedFiles);
        } catch (error) {
            console.error("Unable to save merge session:", error);
        }
    }

    async function restoreMergeSession() {
        try {
            const session = await loadToolSession("merge");

            if (session) {
                selectedFiles = session.files || [];
            }

            renderFiles();
        } catch (error) {
            console.error("Unable to restore merge session:", error);
            renderFiles();
        }
    }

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
                saveMergeSession();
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
                saveMergeSession();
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
                saveMergeSession();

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
        saveMergeSession();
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



    pdfInput.value = "";

    restoreMergeSession();

    mergeButton.addEventListener("click", async () => {

        const formData = new FormData();

        selectedFiles.forEach(file => {
            formData.append("files", file);
        });

        mergeButton.disabled = true;
        mergeButton.textContent = "Merging...";

        try {
            const response = await uploadRequest("/merge", formData);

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
        } finally {
            mergeButton.disabled = selectedFiles.length < 2;
            mergeButton.textContent = "Merge PDFs";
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
    let splitUploadId = null;

    async function saveSplitSession() {
        try {
            if (!selectedSplitFile) {
                await clearToolSession("split");
                return;
            }

            const selectedMode = document.querySelector(
                'input[name="split-mode"]:checked'
            );

            await saveToolSession("split", [selectedSplitFile], {
                mode: selectedMode ? selectedMode.value : "all",
                ranges: pageRangesInput.value
            });

        } catch (error) {
            console.error("Unable to save split session:", error);
        }
    }

    // Check the selected PDF
    async function checkSplitFile(file) {
        if (!file) return;

        await removeTemporaryUpload(splitUploadId);
        splitUploadId = null;
        selectedSplitFile = null;
        await clearToolSession("split");
        splitFileInfo.hidden = true;
        splitOptions.hidden = true;
        splitButton.disabled = true;

        const formData = new FormData();
        formData.append("file", file);

        try {
            const response = await uploadRequest("/split", formData);

            const result = await response.json();

            if (!response.ok) {
                alert(result.error || "Unable to read this PDF.");
                return;
            }

            selectedSplitFile = file;
            splitUploadId = result.upload_id;
            splitFileName.textContent = result.filename;
            splitPageCount.textContent = `${result.page_count} pages`;

            splitFileInfo.hidden = false;
            splitOptions.hidden = false;
            addSingleFileRemoveButton(splitFileInfo, async () => {
                await removeTemporaryUpload(splitUploadId);
                splitUploadId = null;
                selectedSplitFile = null;
                splitFileInfo.hidden = true;
                splitOptions.hidden = true;
                splitButton.disabled = true;
                await clearToolSession("split");
            });
            splitButton.disabled = false;

            saveSplitSession();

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
            saveSplitSession();
        });
    });

    pageRangesInput.addEventListener("input", () => {
        saveSplitSession();
    });

    // Restore the saved Split session
    async function restoreSplitSession() {
        try {
            const session = await loadToolSession("split");

            if (!session || !session.files || session.files.length === 0) {
                return;
            }

            const settings = session.settings || {};
            const savedMode = settings.mode || "all";

            const modeInput = document.querySelector(
                `input[name="split-mode"][value="${savedMode}"]`
            );

            if (modeInput) {
                modeInput.checked = true;
            }

            pageRangesInput.value = settings.ranges || "";
            rangeInputSection.hidden = savedMode !== "ranges";

            await checkSplitFile(session.files[0]);

        } catch (error) {
            console.error("Unable to restore split session:", error);
        }
    }

    restoreSplitSession();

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

        formData.append("upload_id", splitUploadId);
        formData.append("mode", selectedMode.value);
        formData.append("ranges", pageRangesInput.value);

        splitButton.disabled = true;
        splitButton.textContent = "Splitting...";

        try {
            const response = await uploadRequest("/split/process", formData);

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
            splitButton.disabled = !selectedSplitFile;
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
    let rotateUploadId = null;

    // Save the Rotate session
    async function saveRotateSession() {
        try {
            if (!selectedRotateFile) {
                await clearToolSession("rotate");
                return;
            }

            const rotations = {};

            document.querySelectorAll(".rotate-page-select").forEach(select => {
                rotations[select.dataset.page] = select.value;
            });

            await saveToolSession("rotate", [selectedRotateFile], {
                allPages: rotateAllPages.value,
                rotations
            });

        } catch (error) {
            console.error("Unable to save rotate session:", error);
        }
    }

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
            pageSelect.dataset.page = page;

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
                saveRotateSession();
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

        saveRotateSession();
    });

    // Restore the saved Rotate session
    async function restoreRotateSession() {
        try {
            const session = await loadToolSession("rotate");

            if (!session || !session.files || session.files.length === 0) {
                return;
            }

            const settings = session.settings || {};

            await checkRotateFile(session.files[0]);

            if (!selectedRotateFile) {
                return;
            }

            rotateAllPages.value = settings.allPages || "0";

            const rotations = settings.rotations || {};

            document.querySelectorAll(".rotate-page-select").forEach(select => {
                const page = select.dataset.page;
                select.value = rotations[page] || "0";
            });
            await saveRotateSession();

        } catch (error) {
            console.error("Unable to restore rotate session:", error);
        }
    }



    async function checkRotateFile(file) {
        if (!file) return;

        await removeTemporaryUpload(rotateUploadId);
        rotateUploadId = null;
        selectedRotateFile = null;
        await clearToolSession("rotate");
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
            const response = await uploadRequest("/rotate", formData);

            const result = await response.json();

            if (!response.ok) {
                rotateStatus.textContent =
                    result.error || "Unable to read this PDF.";
                return;
            }

            selectedRotateFile = file;
            rotateUploadId = result.upload_id;

            rotateFileName.textContent = result.filename;
            renderRotatePages(result.page_count);
            rotatePageCount.textContent =
                `${result.page_count} pages`;

            rotateFileInfo.hidden = false;
            rotateOptions.hidden = false;
            addSingleFileRemoveButton(rotateFileInfo, async () => {
                await removeTemporaryUpload(rotateUploadId);
                rotateUploadId = null;
                selectedRotateFile = null;
                rotateFileInfo.hidden = true;
                rotateOptions.hidden = true;
                rotateButton.disabled = true;
                await clearToolSession("rotate");
            });
            rotateStatus.textContent = "";

            saveRotateSession();

        } catch (error) {
            rotateStatus.textContent =
                "Unable to read this PDF. Please try again.";

        } finally {
            rotateInput.value = "";
        }
    }

    restoreRotateSession();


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

        formData.append("upload_id", rotateUploadId);
        formData.append("rotations", JSON.stringify(rotations));

        rotateButton.disabled = true;
        rotateButton.textContent = "Rotating...";
        rotateStatus.textContent = "Rotating your PDF...";

        try {
            const response = await uploadRequest("/rotate/process", formData);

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
            rotateButton.disabled = !selectedRotateFile;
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
    let extractUploadId = null;

    async function saveExtractSession() {
        try {
            if (!selectedExtractFile) {
                await clearToolSession("extract");
                return;
            }

            await saveToolSession("extract", [selectedExtractFile], {
                pages: extractPages.value
            });

        } catch (error) {
            console.error("Unable to save extract session:", error);
        }
    }

    async function checkExtractFile(file) {
        if (!file) return;

        extractInput.value = "";

        await removeTemporaryUpload(extractUploadId);
        extractUploadId = null;
        selectedExtractFile = null;
        await clearToolSession("extract");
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
            const response = await uploadRequest("/extract", formData);

            const result = await response.json();

            if (!response.ok) {
                extractStatus.textContent =
                    result.error || "Unable to read this PDF.";
                return;
            }

            selectedExtractFile = file;
            extractUploadId = result.upload_id;
            extractFileName.textContent = result.filename;
            extractPageCount.textContent = `${result.page_count} pages`;

            extractFileInfo.hidden = false;
            extractOptions.hidden = false;
            addSingleFileRemoveButton(extractFileInfo, async () => {
                await removeTemporaryUpload(extractUploadId);
                extractUploadId = null;
                selectedExtractFile = null;
                extractFileInfo.hidden = true;
                extractOptions.hidden = true;
                extractButton.disabled = true;
                await clearToolSession("extract");
            });
            extractStatus.textContent = "";

            saveExtractSession();

        } catch (error) {
            extractStatus.textContent =
                "Unable to read this PDF. Please try again.";
        } finally {
            extractInput.value = "";
        }

    }

    async function restoreExtractSession() {
        try {
            const session = await loadToolSession("extract");

            if (!session || !session.files || session.files.length === 0) {
                return;
            }

            const settings = session.settings || {};

            await checkExtractFile(session.files[0]);

            if (!selectedExtractFile) {
                return;
            }

            extractPages.value = settings.pages || "";

            await saveExtractSession();

        } catch (error) {
            console.error("Unable to restore extract session:", error);
        }
    }

    restoreExtractSession();

    extractPages.addEventListener("input", () => {
        saveExtractSession();
    });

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
        formData.append("upload_id", extractUploadId);
        formData.append("pages", pages);

        extractButton.disabled = true;
        extractButton.textContent = "Extracting...";
        extractStatus.textContent = "Extracting your pages...";

        try {
            const response = await uploadRequest("/extract/process", formData);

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
            extractButton.disabled = !selectedExtractFile;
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

    async function saveImageSession() {
        try {
            if (selectedImages.length === 0) {
                await clearToolSession("image-to-pdf");
                return;
            }

            await saveToolSession("image-to-pdf", selectedImages);

        } catch (error) {
            console.error("Unable to save image session:", error);
        }
    }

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
                saveImageSession();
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
                saveImageSession();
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
                saveImageSession();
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
        saveImageSession();
    }

    // Restore saved images
    async function restoreImageSession() {
        try {
            const session = await loadToolSession("image-to-pdf");

            if (!session || !session.files || session.files.length === 0) {
                renderImages();
                return;
            }

            selectedImages = session.files;
            renderImages();

        } catch (error) {
            console.error("Unable to restore image session:", error);
            renderImages();
        }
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

    restoreImageSession();

    convertButton.addEventListener("click", async () => {

        if (selectedImages.length === 0) {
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

        try {
            const response = await uploadRequest("/image-to-pdf/process", formData);

            if (!response.ok) {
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
