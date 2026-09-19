// Minimal service worker for Extension OS
chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === "install") {
        // Initialize default settings without overwriting existing data
        chrome.storage.local.get(["theme", "background", "pins"], (data) => {
            const defaults = {};
            if (!data.theme) defaults.theme = "auto";
            if (!data.background) defaults.background = { type: "color", value: "default" };
            if (!data.pins) {
                defaults.pins = [
                    { id: crypto.randomUUID(), name: "GitHub", url: "https://github.com" },
                    { id: crypto.randomUUID(), name: "YouTube", url: "https://youtube.com" },
                    { id: crypto.randomUUID(), name: "X", url: "https://x.com" }
                ];
            }
            if (Object.keys(defaults).length > 0) {
                chrome.storage.local.set(defaults);
            }
        });
    }
});
