/* BlockTube Admin Panel — live activity monitor.
   Polls the admin-only JSON endpoint and refreshes the activity table. */
(function () {
  "use strict";

  var table = document.getElementById("admin-live-activity");

  if (!table || typeof window.fetch !== "function") {
    return;
  }

  var body = table.getElementsByTagName("tbody")[0];
  var status = document.getElementById("admin-live-status");

  if (!body) {
    return;
  }

  function refresh() {
    window.fetch("/admin/api/activity", {
      credentials: "same-origin",
      headers: { "X-Requested-With": "fetch" }
    }).then(function (response) {
      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }
      return response.json();
    }).then(function (data) {
      if (data && typeof data.html === "string") {
        body.innerHTML = data.html;
      }
      if (status) {
        status.textContent = "Live \u00b7 updated " + new Date().toLocaleTimeString();
      }
    }).catch(function () {
      if (status) {
        status.textContent = "Live \u00b7 retrying shortly";
      }
    });
  }

  window.setInterval(refresh, 20000);
})();
