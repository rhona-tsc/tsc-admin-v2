const clean = value => String(value || "").trim();

export function safeMediaUrl(value) {
  try {
    const url = new URL(clean(value));
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

export function submissionVideos(act = {}) {
  const values = [act.videoLink1, act.videoLink2, act.videoLink3,
    ...(Array.isArray(act.videoLinks) ? act.videoLinks : [])];
  const seen = new Set();
  return values.flatMap(value => {
    const original = clean(typeof value === "string" ? value : value?.url || value?.link || value?.src);
    if (!original) return [];
    const url = safeMediaUrl(original);
    const key = url || original;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ url, label: `Video ${seen.size}` }];
  });
}

export function videoPreviewDetails(value) {
  const safeUrl = safeMediaUrl(value);
  if (!safeUrl) return null;
  const url = new URL(safeUrl);
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  const youtubeHost = host === "youtube.com" || host.endsWith(".youtube.com")
    || host === "youtube-nocookie.com" || host.endsWith(".youtube-nocookie.com");
  if (host === "youtu.be" || youtubeHost) {
    const id = host === "youtu.be" ? parts[0] : url.searchParams.get("v")
      || (["shorts", "embed", "live"].includes(parts[0]) ? parts[1] : "");
    if (!/^[a-zA-Z0-9_-]{11}$/.test(id || "")) return null;
    return { kind: "embed", provider: "YouTube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      thumbnailUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg` };
  }
  if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
    const index = parts.findIndex(part => /^\d+$/.test(part));
    if (index < 0) return null;
    const embed = new URL(`https://player.vimeo.com/video/${parts[index]}`);
    const privateHash = url.searchParams.get("h") || parts[index + 1];
    if (privateHash && /^[a-zA-Z0-9]+$/.test(privateHash)) embed.searchParams.set("h", privateHash);
    return { kind: "embed", provider: "Vimeo", embedUrl: embed.href, thumbnailUrl: "" };
  }
  if (/\.(?:mp4|webm|mov|m4v|ogv)(?:$)/i.test(url.pathname)) {
    return { kind: "file", provider: "Video file", thumbnailUrl: "" };
  }
  return null;
}

export function autoplayEmbedUrl(value) {
  const url = new URL(value);
  url.searchParams.set("autoplay", "1");
  return url.href;
}
