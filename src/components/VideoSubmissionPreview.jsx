import React from "react";
import { videoPreviewDetails } from "../utils/actSubmissionVideos";

export default function VideoSubmissionPreview({ item, className }) {
  const preview = item.status === "published" ? videoPreviewDetails(item.youtubeUrl) : null;
  if (preview?.provider === "YouTube") {
    return (
      <div>
        {item.youtubePrivacyStatus !== "private" && (
          <iframe
            className={className}
            src={preview.embedUrl}
            title={item.youtubeTitle || item.suppliedTitle || "Musician video on YouTube"}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="encrypted-media; picture-in-picture"
            allowFullScreen
          />
        )}
        <a className="mt-2 inline-block text-sm text-blue-700 underline" href={item.youtubeUrl} target="_blank" rel="noopener noreferrer">
          {item.youtubePrivacyStatus === "private" ? "Open private video on YouTube" : "Watch on YouTube"}
        </a>
      </div>
    );
  }
  return item.accessUrl ? <video className={className} src={item.accessUrl} preload="metadata" controls playsInline /> : null;
}
