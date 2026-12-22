(function () {
  "use strict";

  var form = document.getElementById("profile-form");

  if (!form) {
    return;
  }

  var activeTabInput = document.getElementById("profile-active-tab");
  var tabLinks = Array.prototype.slice.call(document.querySelectorAll("[data-profile-tab]"));
  var panels = Array.prototype.slice.call(document.querySelectorAll("[data-profile-panel]"));
  var errorSummary = document.getElementById("profile-error-summary");
  var saveButton = document.getElementById("profile-save");
  var processingCount = 0;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function showFormError(message) {
    if (!errorSummary) {
      errorSummary = document.createElement("div");
      errorSummary.id = "profile-error-summary";
      errorSummary.className = "account-error-box";
      errorSummary.setAttribute("role", "alert");
      form.parentNode.insertBefore(errorSummary, form);
    }

    errorSummary.textContent = message;
    errorSummary.hidden = false;
    if (errorSummary.getBoundingClientRect().top < 0) {
      window.scrollTo(0, 0);
    }
  }

  function clearFormError() {
    if (errorSummary) {
      errorSummary.hidden = true;
      errorSummary.textContent = "";
    }
  }

  function setProcessing(isBusy) {
    processingCount += isBusy ? 1 : -1;
    processingCount = Math.max(0, processingCount);

    if (saveButton) {
      saveButton.disabled = processingCount > 0;
    }
  }

  /* ---------- tabs ---------- */

  function switchTab(tabId, updateUrl) {
    var found = panels.some(function (panel) {
      return panel.getAttribute("data-profile-panel") === tabId;
    });

    if (!found) {
      return;
    }

    panels.forEach(function (panel) {
      panel.hidden = panel.getAttribute("data-profile-panel") !== tabId;
    });

    tabLinks.forEach(function (link) {
      var selected = link.getAttribute("data-profile-tab") === tabId;
      var listItem = link.parentNode;
      if (listItem && listItem.tagName === "LI") {
        listItem.classList.toggle("selected", selected);
      }
      if (selected) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });

    if (activeTabInput) {
      activeTabInput.value = tabId;
    }

    if (updateUrl && window.history && window.history.replaceState) {
      try {
        window.history.replaceState(null, "", "/account/profile?tab=" + encodeURIComponent(tabId));
      } catch (_error) {
        // Keeping the panel open matters more than updating the address.
      }
    }
  }

  tabLinks.forEach(function (link) {
    link.addEventListener("click", function (event) {
      event.preventDefault();
      switchTab(link.getAttribute("data-profile-tab"), true);
    });
  });

  Array.prototype.slice.call(document.querySelectorAll("[data-preview-link]")).forEach(function (link) {
    link.addEventListener("click", function (event) {
      event.preventDefault();
    });
  });

  /* ---------- username availability ---------- */

  var usernameInput = document.getElementById("username");
  var usernameStatus = document.getElementById("username-availability");
  var usernamePreview = document.getElementById("username-url-preview");
  var usernameRequest = 0;
  var usernameBlocked = false;
  var usernameTimer = null;

  function setUsernameStatus(state, message) {
    if (!usernameStatus) {
      return;
    }

    usernameStatus.className = "profile-availability" + (state ? " " + state : "");
    usernameStatus.textContent = message || "";
  }

  function updateUsernamePreview(username) {
    if (usernamePreview) {
      usernamePreview.textContent = "/user/" + (username || "");
    }
  }

  function checkUsername() {
    if (!usernameInput || !usernameStatus) {
      return;
    }

    var requestId = ++usernameRequest;
    var original = usernameInput.getAttribute("data-original-username") || "";
    var username = usernameInput.value.replace(/^\s+|\s+$/g, "");
    updateUsernamePreview(username);

    if (username.toLowerCase() === original.toLowerCase()) {
      usernameBlocked = false;
      setUsernameStatus("", "");
      return;
    }

    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,19}$/.test(username)) {
      usernameBlocked = true;
      setUsernameStatus("invalid", "Use 3-20 letters, numbers, periods, underscores or hyphens, starting with a letter or number.");
      return;
    }

    usernameBlocked = false;
    setUsernameStatus("checking", "Checking availability...");

    fetch("/api/username-available?username=" + encodeURIComponent(username), {
      method: "GET",
      credentials: "same-origin",
      headers: { "Accept": "application/json" }
    }).then(function (response) {
      if (!response.ok) {
        throw new Error("Availability check failed.");
      }
      return response.json();
    }).then(function (result) {
      if (requestId !== usernameRequest) {
        return;
      }

      if (result.valid && result.available) {
        usernameBlocked = false;
        setUsernameStatus("available", result.message || "That username is available.");
      } else {
        usernameBlocked = Boolean(result.valid === false || result.available === false);
        setUsernameStatus(result.valid === false ? "invalid" : "taken", result.message || "That username is not available.");
      }
    }).catch(function () {
      if (requestId !== usernameRequest) {
        return;
      }
      usernameBlocked = false;
      setUsernameStatus("", "Could not check availability right now. Your username will be checked when you save.");
    });
  }

  if (usernameInput) {
    usernameInput.addEventListener("input", function () {
      updateUsernamePreview(usernameInput.value.replace(/^\s+|\s+$/g, ""));
      setUsernameStatus("checking", "Checking availability...");
      window.clearTimeout(usernameTimer);
      usernameTimer = window.setTimeout(checkUsername, 320);
    });

    usernameInput.addEventListener("blur", function () {
      window.clearTimeout(usernameTimer);
      if (usernameStatus && usernameStatus.textContent === "Checking availability...") {
        checkUsername();
      }
    });
  }

  /* ---------- profile picture crop ---------- */

  var avatarInput = document.getElementById("profile_picture");
  var avatarProcessed = document.getElementById("avatar_processed");
  var avatarEditor = document.getElementById("avatar-editor");
  var avatarCanvas = document.getElementById("avatar-crop-canvas");
  var avatarZoom = document.getElementById("avatar-zoom");
  var avatarZoomLabel = document.getElementById("avatar-zoom-label");
  var avatarReset = document.getElementById("avatar-reset-crop");
  var avatarFileError = document.getElementById("avatar-file-error");
  var removeAvatar = document.getElementById("remove_profile_picture");
  var avatarCurrent = document.getElementById("profile-avatar-current");
  var avatarOriginalSrc = avatarCurrent ? avatarCurrent.getAttribute("src") : "/assets/avatar-placeholder.svg";
  var avatarContext = avatarCanvas ? avatarCanvas.getContext("2d") : null;
  var avatarLoadRequest = 0;
  var avatarFileFailed = false;
  var AVATAR_SIZE = 200;
  var avatarState = {
    image: null,
    url: null,
    zoom: 1,
    centerX: 0,
    centerY: 0,
    dragging: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startCenterX: 0,
    startCenterY: 0
  };

  function isAllowedImageFile(file) {
    if (!file) {
      return false;
    }

    var allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    var allowedName = /\.(jpe?g|png|webp)$/i.test(file.name || "");

    if (file.type) {
      return allowedTypes.indexOf(String(file.type).toLowerCase()) !== -1;
    }

    return allowedName;
  }

  function showImageError(element, message) {
    if (!element) {
      return;
    }

    element.textContent = message || "";
    element.hidden = !message;
  }

  function clearAvatarState(revoke) {
    if (revoke && avatarState.url) {
      URL.revokeObjectURL(avatarState.url);
    }
    avatarState.image = null;
    avatarState.url = null;
    avatarState.zoom = 1;
    avatarState.centerX = 0;
    avatarState.centerY = 0;
    avatarState.dragging = false;
  }

  function avatarCropSize() {
    var image = avatarState.image;

    if (!image) {
      return null;
    }

    var scale = Math.max(AVATAR_SIZE / image.naturalWidth, AVATAR_SIZE / image.naturalHeight) * avatarState.zoom;
    var width = AVATAR_SIZE / scale;
    var height = width;
    avatarState.centerX = clamp(avatarState.centerX, width / 2, image.naturalWidth - width / 2);
    avatarState.centerY = clamp(avatarState.centerY, height / 2, image.naturalHeight - height / 2);

    return { width: width, height: height };
  }

  function drawAvatarCrop(saveData) {
    var image = avatarState.image;

    if (!image || !avatarContext) {
      return;
    }

    var crop = avatarCropSize();

    avatarContext.fillStyle = "#ffffff";
    avatarContext.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    avatarContext.drawImage(
      image,
      avatarState.centerX - crop.width / 2,
      avatarState.centerY - crop.height / 2,
      crop.width,
      crop.height,
      0,
      0,
      AVATAR_SIZE,
      AVATAR_SIZE
    );

    if (saveData && avatarProcessed) {
      try {
        var jpegData = avatarCanvas.toDataURL("image/jpeg", 0.86);
        avatarProcessed.value = jpegData.split(",")[1] || "";
        if (avatarCurrent && removeAvatar && !removeAvatar.checked) {
          avatarCurrent.src = jpegData;
        }
      } catch (_error) {
        avatarProcessed.value = "";
        showImageError(avatarFileError, "Your browser could not prepare this picture. Please try another one.");
      }
    }
  }

  function resetAvatarCrop() {
    if (!avatarState.image) {
      return;
    }

    avatarState.zoom = 1;
    avatarState.centerX = avatarState.image.naturalWidth / 2;
    avatarState.centerY = avatarState.image.naturalHeight / 2;
    if (avatarZoom) {
      avatarZoom.value = "1";
    }
    if (avatarZoomLabel) {
      avatarZoomLabel.textContent = "1.0x";
    }
    drawAvatarCrop(true);
  }

  function loadAvatarFile(file) {
    if (!avatarEditor || !avatarCanvas) {
      return;
    }

    var requestId = ++avatarLoadRequest;
    clearAvatarState(true);
    avatarFileFailed = false;
    avatarProcessed.value = "";
    showImageError(avatarFileError, "");
    if (avatarCurrent) {
      avatarCurrent.src = avatarOriginalSrc;
    }

    if (!file) {
      avatarEditor.hidden = true;
      return;
    }

    if (!isAllowedImageFile(file)) {
      avatarInput.value = "";
      avatarEditor.hidden = true;
      avatarFileFailed = true;
      showImageError(avatarFileError, "Please choose a JPG, PNG, or WebP picture. Other file types are not accepted.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      avatarInput.value = "";
      avatarEditor.hidden = true;
      avatarFileFailed = true;
      showImageError(avatarFileError, "That picture is larger than 5 MB. Please choose a smaller file.");
      return;
    }

    var url = URL.createObjectURL(file);
    var image = new Image();
    setProcessing(true);

    image.onload = function () {
      setProcessing(false);
      if (requestId !== avatarLoadRequest) {
        URL.revokeObjectURL(url);
        return;
      }
      avatarFileFailed = false;
      avatarState.image = image;
      avatarState.url = url;
      avatarInput.value = "";
      avatarEditor.hidden = false;
      resetAvatarCrop();
    };

    image.onerror = function () {
      setProcessing(false);
      URL.revokeObjectURL(url);
      if (requestId !== avatarLoadRequest) {
        return;
      }
      avatarInput.value = "";
      avatarEditor.hidden = true;
      avatarProcessed.value = "";
      avatarFileFailed = true;
      showImageError(avatarFileError, "That picture could not be read. Please choose a different JPG, PNG, or WebP file.");
    };

    image.src = url;
  }

  if (avatarInput) {
    avatarInput.addEventListener("change", function () {
      if (removeAvatar) {
        removeAvatar.checked = false;
      }
      loadAvatarFile(avatarInput.files && avatarInput.files[0]);
    });
  }

  if (removeAvatar) {
    removeAvatar.addEventListener("change", function () {
      if (removeAvatar.checked) {
        clearAvatarState(true);
        avatarFileFailed = false;
        avatarInput.value = "";
        avatarProcessed.value = "";
        avatarEditor.hidden = true;
        showImageError(avatarFileError, "");
        if (avatarCurrent) {
          avatarCurrent.src = "/assets/avatar-placeholder.svg";
        }
      } else if (avatarCurrent) {
        avatarCurrent.src = avatarOriginalSrc;
      }
    });
  }

  if (avatarZoom) {
    avatarZoom.addEventListener("input", function () {
      avatarState.zoom = clamp(parseFloat(avatarZoom.value) || 1, 1, 3);
      if (avatarZoomLabel) {
        avatarZoomLabel.textContent = avatarState.zoom.toFixed(1) + "x";
      }
      drawAvatarCrop(true);
    });
  }

  if (avatarReset) {
    avatarReset.addEventListener("click", resetAvatarCrop);
  }

  if (avatarCanvas) {
    avatarCanvas.addEventListener("pointerdown", function (event) {
      if (!avatarState.image) {
        return;
      }
      avatarState.dragging = true;
      avatarState.pointerId = event.pointerId;
      avatarState.startX = event.clientX;
      avatarState.startY = event.clientY;
      avatarState.startCenterX = avatarState.centerX;
      avatarState.startCenterY = avatarState.centerY;
      avatarCanvas.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    avatarCanvas.addEventListener("pointermove", function (event) {
      if (!avatarState.dragging || event.pointerId !== avatarState.pointerId || !avatarState.image) {
        return;
      }

      var crop = avatarCropSize();
      var rect = avatarCanvas.getBoundingClientRect();
      var pixelsPerCanvasPixel = (rect.width || AVATAR_SIZE) / AVATAR_SIZE;
      var deltaX = (event.clientX - avatarState.startX) / pixelsPerCanvasPixel * (crop.width / AVATAR_SIZE);
      var deltaY = (event.clientY - avatarState.startY) / pixelsPerCanvasPixel * (crop.height / AVATAR_SIZE);

      avatarState.centerX = avatarState.startCenterX - deltaX;
      avatarState.centerY = avatarState.startCenterY - deltaY;
      drawAvatarCrop(true);
    });

    function endAvatarDrag(event) {
      if (event.pointerId !== avatarState.pointerId) {
        return;
      }
      avatarState.dragging = false;
      avatarState.pointerId = null;
      try {
        avatarCanvas.releasePointerCapture(event.pointerId);
      } catch (_error) {
        // The pointer capture may already have been released by the browser.
      }
    }

    avatarCanvas.addEventListener("pointerup", endAvatarDrag);
    avatarCanvas.addEventListener("pointercancel", endAvatarDrag);

    avatarCanvas.addEventListener("keydown", function (event) {
      if (!avatarState.image) {
        return;
      }
      var crop = avatarCropSize();
      var stepX = crop.width * (event.shiftKey ? 0.12 : 0.03);
      var stepY = crop.height * (event.shiftKey ? 0.12 : 0.03);

      if (event.key === "ArrowLeft") {
        avatarState.centerX += stepX;
      } else if (event.key === "ArrowRight") {
        avatarState.centerX -= stepX;
      } else if (event.key === "ArrowUp") {
        avatarState.centerY += stepY;
      } else if (event.key === "ArrowDown") {
        avatarState.centerY -= stepY;
      } else {
        return;
      }

      event.preventDefault();
      drawAvatarCrop(true);
    });
  }

  /* ---------- channel colors and live preview ---------- */

  var backgroundColorInput = document.getElementById("channel_background_color");
  var textColorInput = document.getElementById("channel_text_color");
  var linkColorInput = document.getElementById("channel_link_color");
  var paletteSelect = document.getElementById("channel-palette");
  var livePreview = document.getElementById("channel-live-preview");
  var previewText = document.getElementById("preview-text");
  var previewTitle = document.getElementById("preview-title");
  var displayNameInput = document.getElementById("display_name");
  var backgroundPreview = document.getElementById("background-current-preview");
  var backgroundEmptyLabel = document.getElementById("background-preview-empty");
  var palettes = {
    classic: { background: "#ffffff", text: "#000000", link: "#0033cc" },
    sky: { background: "#dbeaf7", text: "#17324d", link: "#004d99" },
    mint: { background: "#e2f0d9", text: "#1f3d1f", link: "#006633" },
    sand: { background: "#f7edd5", text: "#4d3b1f", link: "#a33b00" },
    rose: { background: "#f9e5ef", text: "#4d1f35", link: "#b30059" },
    slate: { background: "#e9edf0", text: "#1f2933", link: "#335c81" },
    midnight: { background: "#1c2b3a", text: "#f2f2f2", link: "#99ccff" }
  };

  function normalizeHex(value) {
    var match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value || "").replace(/^\s+|\s+$/g, ""));
    if (!match) {
      return null;
    }
    var hex = match[1].toLowerCase();
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    return "#" + hex;
  }

  function updateColorSwatch(name, color) {
    var swatch = document.querySelector('[data-color-swatch="' + name + '"]');
    if (swatch && color) {
      swatch.style.backgroundColor = color;
    }
  }

  function matchingPalette(background, text, link) {
    var match = "custom";
    Object.keys(palettes).forEach(function (id) {
      var palette = palettes[id];
      if (palette.background === background && palette.text === text && palette.link === link) {
        match = id;
      }
    });
    return match;
  }

  function updateColors(updatePaletteSelect) {
    if (!backgroundColorInput || !textColorInput || !linkColorInput) {
      return;
    }

    var background = normalizeHex(backgroundColorInput.value);
    var text = normalizeHex(textColorInput.value);
    var link = normalizeHex(linkColorInput.value);

    if (background) {
      updateColorSwatch("channel_background_color", background);
    }
    if (text) {
      updateColorSwatch("channel_text_color", text);
    }
    if (link) {
      updateColorSwatch("channel_link_color", link);
    }

    if (livePreview) {
      if (background) {
        livePreview.style.backgroundColor = background;
      }
      if (text) {
        livePreview.style.color = text;
      }
      Array.prototype.slice.call(livePreview.querySelectorAll("a")).forEach(function (anchor) {
        if (link) {
          anchor.style.color = link;
        }
      });
    }

    if (backgroundPreview && background) {
      backgroundPreview.style.backgroundColor = background;
    }

    if (paletteSelect && updatePaletteSelect) {
      paletteSelect.value = background && text && link
        ? matchingPalette(background, text, link)
        : "custom";
    }
  }

  function applyPalette(paletteId) {
    var palette = palettes[paletteId];

    if (!palette) {
      return;
    }

    backgroundColorInput.value = palette.background;
    textColorInput.value = palette.text;
    linkColorInput.value = palette.link;
    updateColors(true);
  }

  [backgroundColorInput, textColorInput, linkColorInput].forEach(function (input) {
    if (input) {
      input.addEventListener("input", function () {
        updateColors(true);
      });
    }
  });

  if (paletteSelect) {
    paletteSelect.addEventListener("change", function () {
      if (paletteSelect.value !== "custom") {
        applyPalette(paletteSelect.value);
      }
    });
  }

  if (displayNameInput && previewTitle) {
    displayNameInput.addEventListener("input", function () {
      var value = displayNameInput.value.replace(/^\s+|\s+$/g, "");
      previewTitle.textContent = value || usernameInput.value || "yourname";
    });
  }

  if (previewText) {
    var descriptionInput = document.getElementById("channel_description");
    if (descriptionInput) {
      descriptionInput.addEventListener("input", function () {
        var value = descriptionInput.value.replace(/^\s+|\s+$/g, "");
        previewText.textContent = value || "This is how the text on your channel will look.";
      });
    }
  }

  /* ---------- background picture ---------- */

  var backgroundAction = document.getElementById("background_action");
  var backgroundUploadRow = document.getElementById("background-upload-row");
  var backgroundInput = document.getElementById("background_image");
  var backgroundProcessed = document.getElementById("background_processed");
  var backgroundFileError = document.getElementById("background-file-error");
  var backgroundInitialImage = backgroundPreview ? backgroundPreview.style.backgroundImage : "";
  var backgroundPreviewRequest = 0;
  var backgroundFileFailed = false;

  function showBackgroundEmpty(show) {
    if (backgroundEmptyLabel) {
      backgroundEmptyLabel.hidden = !show;
    }
  }

  function setBackgroundPreviewToNone() {
    if (backgroundPreview) {
      backgroundPreview.style.backgroundImage = "none";
    }
    showBackgroundEmpty(true);
  }

  function setBackgroundPreviewToInitial() {
    if (backgroundPreview) {
      backgroundPreview.style.backgroundImage = backgroundInitialImage || "none";
    }
    showBackgroundEmpty(!backgroundInitialImage || backgroundInitialImage === "none");
  }

  function syncBackgroundAction() {
    if (!backgroundAction) {
      return;
    }

    var action = backgroundAction.value;

    if (backgroundUploadRow) {
      backgroundUploadRow.hidden = action !== "upload";
    }

    if (action !== "upload") {
      backgroundInput.value = "";
      backgroundProcessed.value = "";
      backgroundPreviewRequest += 1;
      backgroundFileFailed = false;
      showImageError(backgroundFileError, "");
      if (action === "none") {
        setBackgroundPreviewToNone();
      } else {
        setBackgroundPreviewToInitial();
      }
    }
  }

  function encodeBlob(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var result = String(reader.result || "");
        resolve(result.indexOf(",") >= 0 ? result.split(",")[1] : "");
      };
      reader.onerror = function () {
        reject(new Error("The resized picture could not be encoded."));
      };
      reader.readAsDataURL(blob);
    });
  }

  function canvasToJpegBlob(canvas, quality) {
    return new Promise(function (resolve) {
      canvas.toBlob(resolve, "image/jpeg", quality);
    });
  }

  function loadImageElement(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var image = new Image();

      image.onload = function () {
        URL.revokeObjectURL(url);
        resolve(image);
      };

      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("That picture could not be read. Please choose a different JPG, PNG, or WebP file."));
      };

      image.src = url;
    });
  }

  function loadBackgroundFile(file) {
    var requestId = ++backgroundPreviewRequest;
    backgroundFileFailed = false;
    backgroundProcessed.value = "";
    showImageError(backgroundFileError, "");

    if (!file) {
      setBackgroundPreviewToInitial();
      return;
    }

    if (!isAllowedImageFile(file)) {
      backgroundInput.value = "";
      backgroundFileFailed = true;
      setBackgroundPreviewToInitial();
      showImageError(backgroundFileError, "Please choose a JPG, PNG, or WebP picture. Other file types are not accepted.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      backgroundInput.value = "";
      backgroundFileFailed = true;
      setBackgroundPreviewToInitial();
      showImageError(backgroundFileError, "That picture is larger than 5 MB. Please choose a smaller file.");
      return;
    }

    (async function () {
      setProcessing(true);

      try {
        var image = await loadImageElement(file);

        if (requestId !== backgroundPreviewRequest) {
          return;
        }

        var width = image.naturalWidth;
        var height = image.naturalHeight;

        if (!width || !height) {
          throw new Error("The picture has no readable size.");
        }

        var scale = Math.min(1, 1200 / width, 1200 / height);
        var targetWidth = Math.max(1, Math.round(width * scale));
        var targetHeight = Math.max(1, Math.round(height * scale));

        if (targetWidth < 48 || targetHeight < 48) {
          throw new Error("Channel background pictures must be at least 48 x 48 pixels.");
        }

        var canvas = document.createElement("canvas");
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        var context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, targetWidth, targetHeight);
        context.drawImage(image, 0, 0, targetWidth, targetHeight);

        var qualities = [0.82, 0.7, 0.58, 0.46, 0.36];
        var blob = null;

        for (var attempt = 0; attempt < qualities.length; attempt += 1) {
          blob = await canvasToJpegBlob(canvas, qualities[attempt]);

          if (!blob) {
            throw new Error("Your browser could not prepare this picture. Please try another one.");
          }

          if (blob.size <= 1350 * 1024) {
            break;
          }
        }

        if (requestId !== backgroundPreviewRequest) {
          return;
        }

        if (!blob || blob.size > 1350 * 1024) {
          throw new Error("The background picture is still too large after resizing. Please choose a simpler picture.");
        }

        var base64 = await encodeBlob(blob);

        if (requestId !== backgroundPreviewRequest) {
          return;
        }

        if (!base64 || base64.length > 1900000) {
          throw new Error("The background picture is too large after resizing. Please choose a smaller picture.");
        }

        backgroundProcessed.value = base64;
        backgroundFileFailed = false;
        backgroundInput.value = "";
        if (backgroundPreview) {
          backgroundPreview.style.backgroundImage = 'url("data:image/jpeg;base64,' + base64 + '")';
          updateColors(false);
        }
        showBackgroundEmpty(false);
      } catch (error) {
        if (requestId !== backgroundPreviewRequest) {
          return;
        }
        backgroundInput.value = "";
        backgroundProcessed.value = "";
        backgroundFileFailed = true;
        setBackgroundPreviewToInitial();
        showImageError(backgroundFileError, error.message || "That picture could not be prepared. Please try another one.");
      } finally {
        setProcessing(false);
      }
    })();
  }

  if (backgroundAction) {
    backgroundAction.addEventListener("change", syncBackgroundAction);
  }

  if (backgroundInput) {
    backgroundInput.addEventListener("change", function () {
      loadBackgroundFile(backgroundInput.files && backgroundInput.files[0]);
    });
  }

  /* ---------- module arrangement ---------- */

  var moduleSelects = Array.prototype.slice.call(document.querySelectorAll("[data-module-position]"));

  moduleSelects.forEach(function (select) {
    select.addEventListener("change", function () {
      var previousValue = select.getAttribute("data-previous-value") || select.value;
      var newValue = select.value;

      moduleSelects.forEach(function (other) {
        if (other !== select && other.value === newValue) {
          other.value = previousValue;
          other.setAttribute("data-previous-value", other.value);
        }
      });

      select.setAttribute("data-previous-value", newValue);
    });

    select.setAttribute("data-previous-value", select.value);
  });

  /* ---------- submit ---------- */

  form.addEventListener("submit", function (event) {
    var username = usernameInput ? usernameInput.value.replace(/^\s+|\s+$/g, "") : "";

    if (processingCount > 0) {
      event.preventDefault();
      showFormError("Please wait a moment while your picture finishes processing, then click Save Changes again.");
      return;
    }

    if (avatarFileFailed) {
      event.preventDefault();
      showFormError("Please choose a different profile picture, or check \"Remove my profile picture and use the default picture\".");
      switchTab("profile", true);
      return;
    }

    if (backgroundFileFailed) {
      event.preventDefault();
      showFormError("Please choose a different background picture, or change the Background Image option.");
      switchTab("design", true);
      return;
    }

    if (usernameBlocked) {
      event.preventDefault();
      showFormError("Please choose an available username before saving your profile.");
      if (usernameInput) {
        switchTab("profile", true);
        usernameInput.focus();
      }
      return;
    }

    if (usernameInput && !/^[A-Za-z0-9][A-Za-z0-9._-]{2,19}$/.test(username)) {
      event.preventDefault();
      showFormError("Please enter a valid username before saving your profile.");
      switchTab("profile", true);
      usernameInput.focus();
      return;
    }
  });

  // Initialize previews from the values rendered by the server.
  updateColors(false);
})();
