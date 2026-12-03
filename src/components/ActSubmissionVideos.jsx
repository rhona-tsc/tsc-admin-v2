import React, { useState } from "react";
import { autoplayEmbedUrl, submissionVideos, videoPreviewDetails } from "../utils/actSubmissionVideos.js";

function VideoPreview({ video, actName, scope, activeVideoKey, onPlay }) {
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const details = videoPreviewDetails(video.url);
  const playing = activeVideoKey === `${scope}:${video.url}`;
  const play = () => { setPlaybackFailed(false); onPlay(`${scope}:${video.url}`); };
  return <article className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
    {playing && details?.kind === "embed" ? <iframe
      src={autoplayEmbedUrl(details.embedUrl)}
      title={`${actName} — ${video.label}`}
      className="aspect-video w-full bg-black"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
    /> : playing && details?.kind === "file" && !playbackFailed ? <video
      src={video.url} controls autoPlay playsInline preload="none"
      aria-label={`${actName} — ${video.label}`} className="aspect-video w-full bg-black"
      onError={() => setPlaybackFailed(true)}
    /> : details && !playbackFailed ? <button type="button" onClick={play}
      className="group relative flex aspect-video w-full items-center justify-center overflow-hidden bg-slate-900 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
      aria-label={`Play ${video.label} for ${actName}`}>
      {details.thumbnailUrl && !thumbnailFailed && <img src={details.thumbnailUrl} alt="" loading="lazy"
        onError={() => setThumbnailFailed(true)} className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-105" />}
      <span className="absolute inset-0 bg-black/20" />
      <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-black/75 text-xl shadow" aria-hidden="true">▶</span>
      {(!details.thumbnailUrl || thumbnailFailed) && <span className="absolute bottom-3 text-xs font-medium">Play {details.provider} video</span>}
    </button> : <div className="flex aspect-video items-center justify-center bg-slate-100 p-4 text-center text-sm text-slate-600">
      {!video.url ? "This video link is invalid." : playbackFailed ? "This video could not play here. Use the original link below." : "Watch this video using the original link below."}
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <span className="text-xs font-semibold text-slate-700">{video.label}{details ? ` · ${details.provider}` : ""}</span>
      {video.url && <a href={video.url} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-blue-700 underline">Open original video<span className="sr-only"> — {actName}, {video.label} (new tab)</span></a>}
    </div>
  </article>;
}

export default function ActSubmissionVideos({ act, scope, activeVideoKey, onPlay }) {
  const videos = submissionVideos(act);
  if (!videos.length) return <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">No video links were supplied.</p>;
  return <div className={`grid gap-3 ${videos.length > 1 ? "sm:grid-cols-2" : "max-w-2xl"} ${videos.length > 2 ? "lg:grid-cols-3" : ""}`}>
    {videos.map((video, index) => <VideoPreview key={`${scope}:${index}:${video.url}`} video={video} actName={act.actName || "Act"}
      scope={scope} activeVideoKey={activeVideoKey} onPlay={onPlay} />)}
  </div>;
}
