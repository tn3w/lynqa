const script = document.currentScript || document.querySelector('script[src*="lynqa"]')

// Package root: the src may point at the CDN package ("…/lynqa") or straight
// at a file ("…/lynqa/src/api.js"); assets live next to the package.
const src = (script?.getAttribute("src") || "")
	.split("?")[0]
	.replace(/\/$/, "")
	.replace(/\/src\/[^/]+$/, "")
	.replace(/\/[^/]*\.js$/, "")

export const API = (
	window.LYNQA_API ||
	script?.getAttribute("data-api") ||
	"https://lynqa.tn3w.dev/api"
).replace(/\/$/, "")

export const ASSET_BASE = (script?.getAttribute("data-assets") || src) + "/assets/"

export const SCRIPT = script
