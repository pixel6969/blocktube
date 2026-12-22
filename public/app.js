(function () {
  "use strict";

  var notice = document.getElementById("site-notice");
  var noticeText = document.getElementById("site-notice-text");
  var noticeClose = document.getElementById("site-notice-close");
  var listHeading = document.getElementById("hpVideoListHead");
  var videoList = document.getElementById("homepage-video-list");
  var tabLinks = Array.prototype.slice.call(document.querySelectorAll(".tab-link"));
  var moreLinks = Array.prototype.slice.call(document.querySelectorAll(".see-more-link"));

  var listMeta = {
    featured: {
      heading: "Featured Videos",
      more: "See More Featured Videos",
      hash: "#browse-featured"
    },
    mostViewed: {
      heading: "Most Viewed Videos",
      more: "See More Most Viewed Videos",
      hash: "#browse-most-viewed"
    },
    mostDiscussed: {
      heading: "Most Discussed Videos",
      more: "See More Most Discussed Videos",
      hash: "#browse-most-discussed"
    },
    topFavorites: {
      heading: "Top Favorited",
      more: "See More Top Favorited",
      hash: "#browse-top-favorited"
    }
  };

  function showNotice(message) {
    if (!notice || !noticeText) {
      return;
    }

    noticeText.textContent = message;
    notice.hidden = false;

    if (notice.getBoundingClientRect().top < 0) {
      window.scrollTo(0, 0);
    }
  }

  function hideNotice() {
    if (notice) {
      notice.hidden = true;
    }
  }

  function setTab(tabName) {
    var meta = listMeta[tabName];

    if (!meta) {
      return;
    }

    tabLinks.forEach(function (link) {
      var isActive = link.getAttribute("data-tab") === tabName;
      link.classList.toggle("hilite", isActive);

      if (isActive) {
        link.setAttribute("aria-current", "true");
      } else {
        link.removeAttribute("aria-current");
      }
    });

    moreLinks.forEach(function (link) {
      link.textContent = meta.more;
      link.setAttribute("href", meta.hash);
    });

    if (listHeading) {
      listHeading.textContent = meta.heading;
    }

    if (videoList) {
      videoList.setAttribute("data-list", tabName);
    }
  }

  tabLinks.forEach(function (link) {
    link.addEventListener("click", function (event) {
      event.preventDefault();
      setTab(link.getAttribute("data-tab"));
    });
  });

  function placeholderMessage(label) {
    if (label === "video") {
      return "Video pages are not part of this homepage preview.";
    }

    if (label === "channel") {
      return "Channel pages are not part of this homepage preview.";
    }

    if (label === "upload") {
      return "Uploading is not part of this homepage preview.";
    }

    return label + " is not part of this homepage preview.";
  }

  document.addEventListener("click", function (event) {
    var link = event.target.closest("[data-placeholder]");

    if (!link) {
      return;
    }

    event.preventDefault();
    showNotice(placeholderMessage(link.getAttribute("data-placeholder")));
  });

  document.querySelectorAll(".search-form").forEach(function (form) {
    var input = form.querySelector(".search-term");
    var button = form.querySelector(".search-button");

    function runSearch() {
      var query = input ? input.value.replace(/^\s+|\s+$/g, "") : "";

      if (!query) {
        if (input) {
          input.focus();
        }
        return;
      }

      showNotice('Search results for "' + query + '" are not part of this homepage preview.');
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      runSearch();
    });

    if (button) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        runSearch();
      });
    }
  });

  if (noticeClose) {
    noticeClose.addEventListener("click", function (event) {
      event.preventDefault();
      hideNotice();
    });
  }

  document.querySelectorAll('a[href="#home"]').forEach(function (homeLink) {
    homeLink.addEventListener("click", hideNotice);
  });

  var dropCap = document.querySelector(".action-button-dropcap");

  if (dropCap) {
    function toggleUploadMenu(event) {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
      dropCap.classList.toggle("menu-open");
    }

    dropCap.addEventListener("click", toggleUploadMenu);
    dropCap.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        toggleUploadMenu(event);
      } else if (event.key === "Escape") {
        dropCap.classList.remove("menu-open");
      }
    });

    document.addEventListener("click", function (event) {
      if (!dropCap.contains(event.target)) {
        dropCap.classList.remove("menu-open");
      }
    });
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      hideNotice();
      if (dropCap) {
        dropCap.classList.remove("menu-open");
      }
    }
  });
})();
