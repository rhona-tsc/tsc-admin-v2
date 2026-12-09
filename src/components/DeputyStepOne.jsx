import MusicianInstrumentsAndVocals from './MusicianInstrumentsAndVocals';
import { cloudinaryImage } from "../utils/cloudinaryImage.js";
import React, { useState, useEffect, useRef } from "react";
import DragAndDropImageUploader from "./DragAndDropImageUploader";
import ImageCropModal from "./ImageCropModal";
import { assets } from "../assets/assets";
import Mp3Uploader from "./Mp3Uploader";
import renameAndCompressImage from "../pages/utils/renameAndCompressDeputyImage";
import MusicianReviewsEditor from "./MusicianReviewsEditor";
import { backendUrl } from "../App";
import { VideoSubmissionThumbnail, VideoThumbnailUpload } from "./VideoSubmissionThumbnail";

const AUTH_TOKEN_KEYS = ["token", "adminToken", "musicianToken"];
const AUTH_USER_KEYS = ["userId", "musicianId", "userEmail", "userRole"];

const getStoredAuthToken = () => {
  for (const key of AUTH_TOKEN_KEYS) {
    const value = localStorage.getItem(key) || sessionStorage.getItem(key) || "";
    if (value) return value;
  }
  return "";
};

const decodeJwtPayload = (jwt = "") => {
  try {
    const [, payload] = String(jwt).split(".");
    if (!payload) return null;

    const normalised = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalised.padEnd(
      normalised.length + ((4 - (normalised.length % 4)) % 4),
      "=",
    );

    return JSON.parse(window.atob(padded));
  } catch {
    return null;
  }
};

const isJwtExpiredToken = (jwt = "") => {
  const payload = decodeJwtPayload(jwt);
  if (!payload?.exp) return false;
  return payload.exp * 1000 <= Date.now();
};

const clearExpiredAuth = () => {
  [...AUTH_TOKEN_KEYS, ...AUTH_USER_KEYS].forEach((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });
};

const isAuthorisationUploadError = (err) => {
  const status = Number(err?.response?.status || 0);
  const message = String(
    err?.response?.data?.message ||
      err?.response?.data?.error ||
      err?.message ||
      "",
  ).toLowerCase();

  return (
    status === 401 ||
    status === 403 ||
    message.includes("authorisation") ||
    message.includes("authorization") ||
    message.includes("unauthorised") ||
    message.includes("unauthorized") ||
    message.includes("jwt expired") ||
    message.includes("expired keychain") ||
    message.includes("expired token")
  );
};

const getUploadErrorMessage = (err) => {
  if (isAuthorisationUploadError(err)) {
    return "Your session has expired. Please log in again, then come back to finish your profile uploads.";
  }

  return "Failed to upload image. Please try again.";
};

const DeputyStepOne = ({
  formData = {},
  setFormData = () => {},
  musicianId,
  userRole,
  isUploadingImages = false,
  setIsUploadingImages = () => {},
  isUploadingMp3s = false,
  setIsUploadingMp3s = () => {},
}) => {
  console.log("🟦 DeputyStepOne RENDER", { formData });

  const { address = {} } = formData;

  // -------------------------------------
  // LOCAL STATE
  // -------------------------------------
  const [modalOpen, setModalOpen] = useState(false);
  const [tempImage, setTempImage] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");

  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [tempCoverImage, setTempCoverImage] = useState("");
  const [coverHeroPreviewUrl, setCoverHeroPreviewUrl] = useState("");
  const [authError, setAuthError] = useState("");

  const [userFirstName] = useState(localStorage.getItem("userFirstName") || "");

  const canDownloadModerationImages = ["agent", "admin", "moderator"].some(
    (role) =>
      String(userRole || "")
        .toLowerCase()
        .includes(role),
  );

  // MP3 local state
  const [originalMp3s, setOriginalMp3s] = useState([]);
  const [coverMp3s, setCoverMp3s] = useState([]);

  const ensureUploadAuthorised = () => {
    const token = getStoredAuthToken();

    if (!token || isJwtExpiredToken(token)) {
      clearExpiredAuth();
      const message =
        "Your session has expired. Please log in again, then come back to finish your profile uploads.";
      setAuthError(message);
      return { ok: false, token: "", message };
    }

    setAuthError("");
    return { ok: true, token, message: "" };
  };

  const asArray = (v) => {
    if (Array.isArray(v)) return v;
    if (!v) return [];
    // allow single string url / single object to still show
    return [v];
  };

  const asUrlArray = (v) => {
    const arr = asArray(v);
    // keep only strings (image urls)
    return arr.filter((x) => typeof x === "string" && x.trim());
  };

  const getImageDownloadName = (label, index = 0, url = "") => {
    const first =
      formData.firstName || formData.basicInfo?.firstName || "deputy";
    const last =
      formData.lastName || formData.basicInfo?.lastName || "musician";
    const cleanBase = `${first}-${last}-${label}-${index + 1}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    const extensionMatch = String(url).match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
    const extension = extensionMatch?.[1] || "jpg";
    return `${cleanBase}.${extension}`;
  };

  const handleDownloadImage = async (url, label, index = 0) => {
    if (!url) return;

    const filename = getImageDownloadName(label, index, url);

    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Image download failed");

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      console.error("❌ Failed to download image:", error);
      const fallbackLink = document.createElement("a");
      fallbackLink.href = url;
      fallbackLink.download = filename;
      fallbackLink.target = "_blank";
      fallbackLink.rel = "noopener noreferrer";
      document.body.appendChild(fallbackLink);
      fallbackLink.click();
      document.body.removeChild(fallbackLink);
    }
  };

  const DownloadImageButtons = ({ label, urls = [] }) => {
    if (!canDownloadModerationImages) return null;

    const cleanUrls = asUrlArray(urls);
    if (!cleanUrls.length) return null;

    return (
      <div className="mt-2 flex flex-wrap gap-2">
        {cleanUrls.map((url, index) => (
          <button
            key={`${label}-${url}-${index}`}
            type="button"
            onClick={() => handleDownloadImage(url, label, index)}
            className="text-xs bg-gray-100 border border-gray-300 rounded px-2 py-1 hover:bg-black hover:text-white transition"
          >
            Download {cleanUrls.length > 1 ? `${label} ${index + 1}` : label}
          </button>
        ))}
      </div>
    );
  };

  const asVideoLinksArray = (v) => {
    const arr = asArray(v);
    return arr.map((x) => {
      if (typeof x === "string") return { title: "", url: x };
      return {
        ...x,
        title: typeof x?.title === "string" ? x.title : "",
        url: typeof x?.url === "string" ? x.url : "",
      };
    });
  };

  const asMp3Array = (v) => {
    const arr = asArray(v);
    // normalize to [{title,url}]
    return arr
      .map((x) =>
        typeof x === "string"
          ? { title: "", url: x }
          : { title: x?.title || "", url: x?.url || "" },
      )
      .filter((x) => x.url);
  };

  // -------------------------------------
  // PREFILL MP3s WHEN EDITING
  // -------------------------------------
  useEffect(() => {
    console.log("🎵 PREFILL MP3s FROM formData:", {
      original: formData.originalMp3s,
      cover: formData.coverMp3s,
    });

    setOriginalMp3s(asMp3Array(formData.originalMp3s));
    setCoverMp3s(asMp3Array(formData.coverMp3s));
  }, [formData.originalMp3s, formData.coverMp3s]);

  // -------------------------------------
  // ADDRESS UPDATE
  // -------------------------------------
  const updateAddress = (field, value) => {
    setFormData((prev) => ({
      ...prev,
      address: {
        ...prev.address,
        [field]: value,
      },
    }));
  };

  const blobToFile = (blob, filename) => {
    if (!blob) return null;
    if (blob instanceof File) return blob;
    return new File([blob], filename, { type: blob.type || "image/jpeg" });
  };

  // -------------------------------------
  // PROFILE IMAGE
  // -------------------------------------
  // Restore: On file select, show crop modal and preview, upload only after crop confirm
  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAuthError("");
    setPreviewUrl(""); // Clear preview so it doesn't show old image
    const reader = new FileReader();
    reader.onload = () => {
      setTempImage(reader.result);
      setModalOpen(true);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCroppedImage = async (blob) => {
    const auth = ensureUploadAuthorised();
    if (!auth.ok) {
      alert(auth.message);
      return;
    }

    setIsUploadingImages(true);
    try {
      const file = blobToFile(blob, `profile-${Date.now()}.jpg`);
      const [url] = await renameAndCompressImage({
        images: [file],
        address: formData.address || {},
        token: auth.token,
      });

      setFormData((prev) => ({
        ...prev,
        profilePicture: url,
        profilePhoto: url,
      }));

      setPreviewUrl(url);
      setModalOpen(false);
    } catch (err) {
      console.error("Failed to upload cropped profile picture", err);
      const message = getUploadErrorMessage(err);
      setAuthError(isAuthorisationUploadError(err) ? message : "");
      alert(message);
    } finally {
      setIsUploadingImages(false);
    }
  };

  // -------------------------------------
  // COVER HERO IMAGE
  // -------------------------------------
  // Restore: On file select, show crop modal and preview, upload only after crop confirm
  const handleCoverHeroChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAuthError("");
    setCoverHeroPreviewUrl(""); // Clear preview so it doesn't show old image
    const reader = new FileReader();
    reader.onload = () => {
      setTempCoverImage(reader.result);
      setCoverModalOpen(true);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCoverCroppedImage = async (blob) => {
    const auth = ensureUploadAuthorised();
    if (!auth.ok) {
      alert(auth.message);
      return;
    }

    setIsUploadingImages(true);
    try {
      const file = blobToFile(blob, `cover-hero-${Date.now()}.jpg`);
      const [url] = await renameAndCompressImage({
        images: [file],
        address: formData.address || {},
        token: auth.token,
      });

      setFormData((prev) => ({
        ...prev,
        coverHeroImage: url,
      }));

      setCoverHeroPreviewUrl(url);
      setCoverModalOpen(false);
    } catch (err) {
      console.error("Failed to upload cropped cover hero image", err);
      const message = getUploadErrorMessage(err);
      setAuthError(isAuthorisationUploadError(err) ? message : "");
      alert(message);
    } finally {
      setIsUploadingImages(false);
    }
  };

  // Helper for wardrobe/additional images
  const handleWardrobeImageUpload = async (updated, wardrobeKey) => {
    const auth = ensureUploadAuthorised();
    if (!auth.ok) {
      alert(auth.message);
      return;
    }

    setIsUploadingImages(true);

    try {
      const previous = formData[wardrobeKey] || [];

      const uploaded = await Promise.all(
        (updated || []).map(async (img) => {
          if (typeof img === "string") return img;

          const [url] = await renameAndCompressImage({
            images: [img],
            address: formData.address,
            token: auth.token,
          });

          return url;
        }),
      );

      const deleted = previous.filter(
        (f) => !uploaded.includes(f) && typeof f === "string",
      );

      setFormData((prev) => ({
        ...prev,
        [wardrobeKey]: uploaded,
        deletedImages: [...(prev.deletedImages || []), ...deleted],
      }));
    } catch (err) {
      console.error(`❌ Failed to upload ${wardrobeKey}:`, err);
      const message = getUploadErrorMessage(err);
      setAuthError(isAuthorisationUploadError(err) ? message : "");
      alert(message);
    } finally {
      setIsUploadingImages(false);
    }
  };

  // -------------------------------------
  // PREFILL PREVIEW FOR EDITING
  // -------------------------------------
  useEffect(() => {
    console.log("🟧 Running PREVIEW PREFILL effect");

    // Profile pic preview
    const profilePrefill = formData.profilePicture || formData.profilePhoto;
    if (!previewUrl && profilePrefill) {
      if (profilePrefill instanceof Blob) {
        const url = URL.createObjectURL(profilePrefill);
        setPreviewUrl(url);
      } else if (typeof profilePrefill === "string") {
        setPreviewUrl(profilePrefill);
      }
    }

    // Cover hero preview
    if (!coverHeroPreviewUrl && formData.coverHeroImage) {
      if (formData.coverHeroImage instanceof Blob) {
        const url = URL.createObjectURL(formData.coverHeroImage);
        setCoverHeroPreviewUrl(url);
      } else if (typeof formData.coverHeroImage === "string") {
        setCoverHeroPreviewUrl(formData.coverHeroImage);
      }
    }
  }, [
    formData.profilePicture,
    formData.profilePhoto,
    formData.coverHeroImage,
    previewUrl,
    coverHeroPreviewUrl,
  ]);

  // -------------------------------------
  // CLEANUP URLs
  // -------------------------------------
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (coverHeroPreviewUrl) URL.revokeObjectURL(coverHeroPreviewUrl);
    };
  }, [previewUrl, coverHeroPreviewUrl]);

  // -------------------------------------
  // MP3 SETTERS WITH LOGS
  // -------------------------------------
  const handleSetOriginalMp3s = (updated) => {
    console.log("🎧 Updated original MP3s:", updated);
    setOriginalMp3s(updated);

    setFormData((prev) => ({
      ...prev,
      originalMp3s: updated,
    }));
  };

  const handleSetCoverMp3s = (updated) => {
    console.log("🎤 Updated cover MP3s:", updated);
    setCoverMp3s(updated);

    setFormData((prev) => ({
      ...prev,
      coverMp3s: updated,
    }));
  };

  const profileSrc =
    previewUrl ||
    (typeof formData.profilePicture === "string" && formData.profilePicture) ||
    (typeof formData.profilePhoto === "string" && formData.profilePhoto) ||
    "";

  const coverHeroSrc =
    coverHeroPreviewUrl ||
    (typeof formData.coverHeroImage === "string" && formData.coverHeroImage) ||
    "";

  // ===================================================================
  // UI
  // ===================================================================
  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-semibold text-xl">Welcome {userFirstName}!</h2>

      {authError ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {authError}
        </div>
      ) : null}

      <p>
        Let's gather all the information needed to get you matched with the best
        gigs!
      </p>

      <div className="mt-4 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-5">
        {/* -------------------------------------------------------
            PROFILE PICTURE
        -------------------------------------------------------- */}
        <div className="flex flex-col gap-2 md:col-span-1 lg:col-span-1">
          <label className="block font-semibold mb-1">Profile Picture</label>

          <label
            htmlFor="profilePictureUpload"
            className="bg-black text-white px-3 py-2 rounded cursor-pointer w-full text-center hover:bg-[#ff6667]"
          >
            {formData.profilePicture || formData.profilePhoto
              ? "Change Profile Picture"
              : "Choose Profile Picture"}
          </label>

          <input
            id="profilePictureUpload"
            type="file"
            accept="image/*"
            onChange={handleImageChange}
            className="hidden"
          />

          {profileSrc ? (
            <img
              src={cloudinaryImage(profileSrc, 256)}
              alt="Profile"
              className="mt-2 w-32 h-32 object-cover rounded-full mx-auto"
            />
          ) : (
            <img
              src={assets.profile_placeholder}
              alt="Placeholder"
              className="mt-2 w-32 h-32 object-cover rounded-full mx-auto"
            />
          )}
          <DownloadImageButtons
            label="Profile Picture"
            urls={profileSrc ? [profileSrc] : []}
          />
        </div>

        {/* -------------------------------------------------------
            COVER HERO IMAGE
        -------------------------------------------------------- */}
        <div className="flex flex-col gap-2 md:col-span-1 lg:col-span-1">
          <label className="block font-semibold mb-1">Cover Hero Image</label>

          <label
            htmlFor="coverHeroUpload"
            className="bg-black text-white px-3 py-2 rounded cursor-pointer w-full text-center hover:bg-[#ff6667]"
          >
            {coverHeroSrc ? "Change Cover Image" : "Choose Cover Image"}
          </label>

          <input
            id="coverHeroUpload"
            name="coverHeroImage"
            type="file"
            accept="image/*"
            onChange={handleCoverHeroChange}
            className="hidden"
          />

          {coverHeroSrc ? (
            <img
              src={cloudinaryImage(coverHeroSrc, 1200)}
              alt="Cover Hero"
              className="mt-2 w-full aspect-video object-cover rounded-md border"
            />
          ) : (
            <img
              src={assets.cover_placeholder}
              alt="Cover Placeholder"
              className="mt-2 w-full aspect-video object-cover rounded-md border"
            />
          )}
          <DownloadImageButtons
            label="Cover Hero"
            urls={coverHeroSrc ? [coverHeroSrc] : []}
          />
        </div>

        {/* Address Section */}
        <div className="relative z-10 flex flex-col gap-3 md:col-span-2 lg:col-span-3">
          <h2 className="font-semibold text-lg mb-2">Your Address</h2>

          <input
            type="text"
            placeholder="Street Address"
            value={address.line1 || ""}
            onChange={(e) => updateAddress("line1", e.target.value)}
            className="border border-gray-300 rounded py-1.5 px-3.5 w-full"
          />

          <input
            type="text"
            placeholder="Address Line 2 (Optional)"
            value={address.line2 || ""}
            onChange={(e) => updateAddress("line2", e.target.value)}
            className="border border-gray-300 rounded py-1.5 px-3.5 w-full"
          />

          <div className="flex gap-3">
            <input
              type="text"
              placeholder="Town/City"
              value={address.town || ""}
              onChange={(e) => updateAddress("town", e.target.value)}
              className="border border-gray-300 rounded py-1.5 px-3.5 w-full"
            />
            <input
              type="text"
              placeholder="County"
              value={address.county || ""}
              onChange={(e) => updateAddress("county", e.target.value)}
              className="border border-gray-300 rounded py-1.5 px-3.5 w-full"
            />
          </div>

          <div className="flex gap-3">
            <input
              type="text"
              placeholder="Postcode"
              value={address.postcode || ""}
              onChange={(e) => updateAddress("postcode", e.target.value)}
              className="border border-gray-300 rounded py-1.5 px-3.5 w-full"
            />
            <select
              value={address.country || ""}
              onChange={(e) => updateAddress("country", e.target.value)}
              className="border border-gray-300 rounded py-1.5 px-3.5 w-full"
            >
              <option value="">Select a country</option>
              <option value="United Kingdom">United Kingdom</option>
              <option value="Afghanistan">Afghanistan</option>
              <option value="Albania">Albania</option>
              <option value="Algeria">Algeria</option>
              <option value="Andorra">Andorra</option>
              <option value="Angola">Angola</option>
              <option value="Argentina">Argentina</option>
              <option value="Armenia">Armenia</option>
              <option value="Australia">Australia</option>
              <option value="Austria">Austria</option>
              <option value="Azerbaijan">Azerbaijan</option>
              <option value="Bahamas">Bahamas</option>
              <option value="Bahrain">Bahrain</option>
              <option value="Bangladesh">Bangladesh</option>
              <option value="Barbados">Barbados</option>
              <option value="Belarus">Belarus</option>
              <option value="Belgium">Belgium</option>
              <option value="Belize">Belize</option>
              <option value="Benin">Benin</option>
              <option value="Bhutan">Bhutan</option>
              <option value="Bolivia">Bolivia</option>
              <option value="Bosnia and Herzegovina">
                Bosnia and Herzegovina
              </option>
              <option value="Botswana">Botswana</option>
              <option value="Brazil">Brazil</option>
              <option value="Brunei">Brunei</option>
              <option value="Bulgaria">Bulgaria</option>
              <option value="Burkina Faso">Burkina Faso</option>
              <option value="Burundi">Burundi</option>
              <option value="Cambodia">Cambodia</option>
              <option value="Cameroon">Cameroon</option>
              <option value="Canada">Canada</option>
              <option value="Cape Verde">Cape Verde</option>
              <option value="Central African Republic">
                Central African Republic
              </option>
              <option value="Chad">Chad</option>
              <option value="Chile">Chile</option>
              <option value="China">China</option>
              <option value="Colombia">Colombia</option>
              <option value="Comoros">Comoros</option>
              <option value="Costa Rica">Costa Rica</option>
              <option value="Croatia">Croatia</option>
              <option value="Cuba">Cuba</option>
              <option value="Cyprus">Cyprus</option>
              <option value="Czech Republic">Czech Republic</option>
              <option value="Democratic Republic of the Congo">
                Democratic Republic of the Congo
              </option>
              <option value="Denmark">Denmark</option>
              <option value="Djibouti">Djibouti</option>
              <option value="Dominica">Dominica</option>
              <option value="Dominican Republic">Dominican Republic</option>
              <option value="Ecuador">Ecuador</option>
              <option value="Egypt">Egypt</option>
              <option value="El Salvador">El Salvador</option>
              <option value="Equatorial Guinea">Equatorial Guinea</option>
              <option value="Eritrea">Eritrea</option>
              <option value="Estonia">Estonia</option>
              <option value="Eswatini">Eswatini</option>
              <option value="Ethiopia">Ethiopia</option>
              <option value="Fiji">Fiji</option>
              <option value="Finland">Finland</option>
              <option value="France">France</option>
              <option value="Gabon">Gabon</option>
              <option value="Gambia">Gambia</option>
              <option value="Georgia">Georgia</option>
              <option value="Germany">Germany</option>
              <option value="Ghana">Ghana</option>
              <option value="Greece">Greece</option>
              <option value="Grenada">Grenada</option>
              <option value="Guatemala">Guatemala</option>
              <option value="Guinea">Guinea</option>
              <option value="Guinea-Bissau">Guinea-Bissau</option>
              <option value="Guyana">Guyana</option>
              <option value="Haiti">Haiti</option>
              <option value="Honduras">Honduras</option>
              <option value="Hungary">Hungary</option>
              <option value="Iceland">Iceland</option>
              <option value="India">India</option>
              <option value="Indonesia">Indonesia</option>
              <option value="Iran">Iran</option>
              <option value="Iraq">Iraq</option>
              <option value="Ireland">Ireland</option>
              <option value="Israel">Israel</option>
              <option value="Italy">Italy</option>
              <option value="Ivory Coast">Ivory Coast</option>
              <option value="Jamaica">Jamaica</option>
              <option value="Japan">Japan</option>
              <option value="Jordan">Jordan</option>
              <option value="Kazakhstan">Kazakhstan</option>
              <option value="Kenya">Kenya</option>
              <option value="Kiribati">Kiribati</option>
              <option value="Kuwait">Kuwait</option>
              <option value="Kyrgyzstan">Kyrgyzstan</option>
              <option value="Laos">Laos</option>
              <option value="Latvia">Latvia</option>
              <option value="Lebanon">Lebanon</option>
              <option value="Lesotho">Lesotho</option>
              <option value="Liberia">Liberia</option>
              <option value="Libya">Libya</option>
              <option value="Liechtenstein">Liechtenstein</option>
              <option value="Lithuania">Lithuania</option>
              <option value="Luxembourg">Luxembourg</option>
              <option value="Madagascar">Madagascar</option>
              <option value="Malawi">Malawi</option>
              <option value="Malaysia">Malaysia</option>
              <option value="Maldives">Maldives</option>
              <option value="Mali">Mali</option>
              <option value="Malta">Malta</option>
              <option value="Marshall Islands">Marshall Islands</option>
              <option value="Mauritania">Mauritania</option>
              <option value="Mauritius">Mauritius</option>
              <option value="Mexico">Mexico</option>
              <option value="Micronesia">Micronesia</option>
              <option value="Moldova">Moldova</option>
              <option value="Monaco">Monaco</option>
              <option value="Mongolia">Mongolia</option>
              <option value="Montenegro">Montenegro</option>
              <option value="Morocco">Morocco</option>
              <option value="Mozambique">Mozambique</option>
              <option value="Myanmar">Myanmar</option>
              <option value="Namibia">Namibia</option>
              <option value="Nauru">Nauru</option>
              <option value="Nepal">Nepal</option>
              <option value="Netherlands">Netherlands</option>
              <option value="New Zealand">New Zealand</option>
              <option value="Nicaragua">Nicaragua</option>
              <option value="Niger">Niger</option>
              <option value="Nigeria">Nigeria</option>
              <option value="North Korea">North Korea</option>
              <option value="North Macedonia">North Macedonia</option>
              <option value="Norway">Norway</option>
              <option value="Oman">Oman</option>
              <option value="Pakistan">Pakistan</option>
              <option value="Palau">Palau</option>
              <option value="Palestine">Palestine</option>
              <option value="Panama">Panama</option>
              <option value="Papua New Guinea">Papua New Guinea</option>
              <option value="Paraguay">Paraguay</option>
              <option value="Peru">Peru</option>
              <option value="Philippines">Philippines</option>
              <option value="Poland">Poland</option>
              <option value="Portugal">Portugal</option>
              <option value="Qatar">Qatar</option>
              <option value="Republic of the Congo">
                Republic of the Congo
              </option>
              <option value="Romania">Romania</option>
              <option value="Russia">Russia</option>
              <option value="Rwanda">Rwanda</option>
              <option value="Saint Kitts and Nevis">
                Saint Kitts and Nevis
              </option>
              <option value="Saint Lucia">Saint Lucia</option>
              <option value="Saint Vincent and the Grenadines">
                Saint Vincent and the Grenadines
              </option>
              <option value="Samoa">Samoa</option>
              <option value="San Marino">San Marino</option>
              <option value="Sao Tome and Principe">
                Sao Tome and Principe
              </option>
              <option value="Saudi Arabia">Saudi Arabia</option>
              <option value="Senegal">Senegal</option>
              <option value="Serbia">Serbia</option>
              <option value="Seychelles">Seychelles</option>
              <option value="Sierra Leone">Sierra Leone</option>
              <option value="Singapore">Singapore</option>
              <option value="Slovakia">Slovakia</option>
              <option value="Slovenia">Slovenia</option>
              <option value="Solomon Islands">Solomon Islands</option>
              <option value="Somalia">Somalia</option>
              <option value="South Africa">South Africa</option>
              <option value="South Korea">South Korea</option>
              <option value="South Sudan">South Sudan</option>
              <option value="Spain">Spain</option>
              <option value="Sri Lanka">Sri Lanka</option>
              <option value="Sudan">Sudan</option>
              <option value="Suriname">Suriname</option>
              <option value="Sweden">Sweden</option>
              <option value="Switzerland">Switzerland</option>
              <option value="Syria">Syria</option>
              <option value="Taiwan">Taiwan</option>
              <option value="Tajikistan">Tajikistan</option>
              <option value="Tanzania">Tanzania</option>
              <option value="Thailand">Thailand</option>
              <option value="Timor-Leste">Timor-Leste</option>
              <option value="Togo">Togo</option>
              <option value="Tonga">Tonga</option>
              <option value="Trinidad and Tobago">Trinidad and Tobago</option>
              <option value="Tunisia">Tunisia</option>
              <option value="Turkey">Turkey</option>
              <option value="Turkmenistan">Turkmenistan</option>
              <option value="Tuvalu">Tuvalu</option>
              <option value="Uganda">Uganda</option>
              <option value="Ukraine">Ukraine</option>
              <option value="United Arab Emirates">United Arab Emirates</option>
              <option value="United States">United States</option>
              <option value="Uruguay">Uruguay</option>
              <option value="Uzbekistan">Uzbekistan</option>
              <option value="Vanuatu">Vanuatu</option>
              <option value="Vatican City">Vatican City</option>
              <option value="Venezuela">Venezuela</option>
              <option value="Vietnam">Vietnam</option>
              <option value="Yemen">Yemen</option>
              <option value="Zambia">Zambia</option>
              <option value="Zimbabwe">Zimbabwe</option>
            </select>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <label
          htmlFor="dietaryRequirements"
          className="block font-semibold mb-1"
        >
          Dietary requirements or allergies *
        </label>
        <p className="mb-2 text-sm text-gray-600">
          We use this when you are allocated to a booking. Please enter “No
          dietary requirements” if you have none.
        </p>
        <input
          id="dietaryRequirements"
          name="dietaryRequirements"
          type="text"
          required
          value={formData.dietaryRequirements || ""}
          onChange={(e) =>
            setFormData((prev) => ({
              ...prev,
              dietaryRequirements: e.target.value,
            }))
          }
          placeholder="e.g. Pescatarian, nut allergy, or No dietary requirements"
          className="border border-gray-300 rounded py-1.5 px-3.5 w-full"
        />
      </div>

      {/* Digital Wardrobe Section */}
      <div className="mt-4 space-y-2">
        <label className="block font-semibold mb-1">Digital Wardrobe</label>
        <p>
          Kindly add photos that showcase you in the following standard gig
          attire, i.e. Black Tie, Formal, Smart-Casual, and Session Black
        </p>

        {/* BLACK TIE */}
        <div>
          <label className="block font-semibold mb-1">
            Black Tie Attire (i.e. elegant long dresses, tuxedos with bow tie,
            etc.)
          </label>
          <p
            className={`text-sm ${isUploadingImages ? "text-gray-500 animate-pulse" : "text-gray-500"}`}
          >
            {isUploadingImages ? "Uploading your images..." : ""}
          </p>

          <DragAndDropImageUploader
            label="Black Tie Attire"
            files={asUrlArray(formData.digitalWardrobeBlackTie)}
            setFiles={async (updatedFn) => {
              const previous = formData.digitalWardrobeBlackTie || [];
              const updated =
                typeof updatedFn === "function"
                  ? updatedFn(previous)
                  : updatedFn;
              await handleWardrobeImageUpload(
                updated,
                "digitalWardrobeBlackTie",
              );
            }}
          />
          <DownloadImageButtons
            label="Black Tie"
            urls={formData.digitalWardrobeBlackTie}
          />
        </div>

        {/* FORMAL */}
        <div>
          <label className="block font-semibold mb-1">Formal Attire</label>
          <p
            className={`text-sm ${isUploadingImages ? "text-gray-500 animate-pulse" : "text-gray-500"}`}
          >
            {isUploadingImages ? "Uploading your images..." : ""}
          </p>

          <DragAndDropImageUploader
            label="Formal Attire"
            files={asUrlArray(formData.digitalWardrobeFormal)}
            setFiles={async (updatedFn) => {
              const previous = formData.digitalWardrobeFormal || [];
              const updated =
                typeof updatedFn === "function"
                  ? updatedFn(previous)
                  : updatedFn;
              await handleWardrobeImageUpload(updated, "digitalWardrobeFormal");
            }}
          />
          <DownloadImageButtons
            label="Formal"
            urls={formData.digitalWardrobeFormal}
          />
        </div>

        {/* SMART CASUAL */}
        <div>
          <label className="block font-semibold mb-1">
            Smart Casual Attire
          </label>
          <p
            className={`text-sm ${isUploadingImages ? "text-gray-500 animate-pulse" : "text-gray-500"}`}
          >
            {isUploadingImages ? "Uploading your images..." : ""}
          </p>

          <DragAndDropImageUploader
            label="Smart Casual Attire"
            files={asUrlArray(formData.digitalWardrobeSmartCasual)}
            setFiles={async (updatedFn) => {
              const previous = formData.digitalWardrobeSmartCasual || [];
              const updated =
                typeof updatedFn === "function"
                  ? updatedFn(previous)
                  : updatedFn;
              await handleWardrobeImageUpload(
                updated,
                "digitalWardrobeSmartCasual",
              );
            }}
          />
          <DownloadImageButtons
            label="Smart Casual"
            urls={formData.digitalWardrobeSmartCasual}
          />
        </div>

        {/* Session All Black */}
        <div>
          <label className="block font-semibold mb-1">Session All Black</label>
          <p
            className={`text-sm ${isUploadingImages ? "text-gray-500 animate-pulse" : "text-gray-500"}`}
          >
            {isUploadingImages ? "Uploading your images..." : ""}
          </p>
          <DragAndDropImageUploader
            label="Session All Black"
            files={asUrlArray(formData.digitalWardrobeSessionAllBlack)}
            setFiles={async (updatedFn) => {
              const previous = formData.digitalWardrobeSessionAllBlack || [];
              const updated =
                typeof updatedFn === "function"
                  ? updatedFn(previous)
                  : updatedFn;
              await handleWardrobeImageUpload(
                updated,
                "digitalWardrobeSessionAllBlack",
              );
            }}
          />
          <DownloadImageButtons
            label="Session All Black"
            urls={formData.digitalWardrobeSessionAllBlack}
          />
        </div>
      </div>

      {/* Additional Images */}
      <div>
        <label className="block font-semibold">Additional Images</label>
        <p className="text-sm text-gray-500">
          Please include any action shots or professional studio shots of you
        </p>
        <p
          className={`text-sm ${isUploadingImages ? "text-gray-500 animate-pulse" : "text-gray-500"}`}
        >
          {isUploadingImages ? "Uploading your images..." : ""}
        </p>

        <DragAndDropImageUploader
          label="Additional Images"
          files={asUrlArray(formData.additionalImages)}
          setFiles={async (updatedFn) => {
            const previous = formData.additionalImages || [];
            const updated =
              typeof updatedFn === "function" ? updatedFn(previous) : updatedFn;
            await handleWardrobeImageUpload(updated, "additionalImages");
          }}
        />
        <DownloadImageButtons
          label="Additional Image"
          urls={formData.additionalImages}
        />
      </div>

      <MusicianInstrumentsAndVocals formData={formData} setFormData={setFormData} />

      {/* Function Band Video Links */}
      <div className="mt-4">
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
          <p className="font-semibold">Upload your video files</p>
          <p className="mt-1">Choose the original video file from your device. We do not accept YouTube, Vimeo, Google Drive or other external video links.</p>
          <p className="mt-1">To include footage from a social post, upload the video file here. Your footage will be checked before it appears on your profile.</p>
        </div>
        <label className="block font-semibold mb-1">
          Function Band Videos
        </label>
        <p className="text-sm text-gray-500">
          Upload your cover band videos here. Please note unbranded
          footage is preferred. If branded footage is supplied we may not
          include this in your profile, or we may edit the video to remove
          branding.
        </p>

        <DirectVideoUploader musicianId={musicianId} category="function" />
        {canDownloadModerationImages && (
          <SortableVideoLinkList
            links={asVideoLinksArray(formData.functionBandVideoLinks)}
            setLinks={(updated) => setFormData((prev) => ({ ...prev, functionBandVideoLinks: updated }))}
            placeholderPrefix="Function"
          />
        )}

        {canDownloadModerationImages && (
          <SortableVideoLinkList
            links={asVideoLinksArray(
              formData.tscApprovedFunctionBandVideoLinks,
            )}
            setLinks={(updated) => {
              console.log("🎥 [VID-FUNCTION-TSC] UPDATE", {
                previous: formData.tscApprovedFunctionBandVideoLinks,
                updated,
              });

              setFormData((prev) => ({
                ...prev,
                tscApprovedFunctionBandVideoLinks: updated,
              }));
            }}
            placeholderPrefix="tscApprovedFunction"
          />
        )}
      </div>

      {/* Original Band Video Links */}
      <div className="mt-4">
        <label className="block font-semibold mb-1">
          Original Band Videos
        </label>
        <p className="text-sm text-gray-500">
          Upload your original band videos here.
        </p>

        <DirectVideoUploader musicianId={musicianId} category="original" />
        {canDownloadModerationImages && (
          <SortableVideoLinkList
            links={asVideoLinksArray(formData.originalBandVideoLinks)}
            setLinks={(updated) => setFormData((prev) => ({ ...prev, originalBandVideoLinks: updated }))}
            placeholderPrefix="Original"
          />
        )}

        {canDownloadModerationImages && (
          <SortableVideoLinkList
            links={formData.tscApprovedOriginalBandVideoLinks || []}
            setLinks={(updated) => {
              console.log("🎥 [VID-ORIGINAL-TSC] UPDATE", {
                previous: formData.tscApprovedOriginalBandVideoLinks,
                updated,
              });

              setFormData((prev) => ({
                ...prev,
                tscApprovedOriginalBandVideoLinks: updated,
              }));
            }}
            placeholderPrefix="tscApprovedOriginal"
          />
        )}
      </div>

      {canDownloadModerationImages && <div className="mt-4 rounded-lg border border-gray-200 p-4">
        <label className="block font-semibold mb-1">Social highlight posts</label>
        <p className="text-sm text-gray-500 mb-3">
          Add links to individual Instagram, TikTok or Facebook posts to use as image-only highlights. Use a specific post URL rather than your profile handle. These links will not create a playable social embed or display your username. Submit any video you want visitors to play separately in the video sections above.
        </p>
        <SortableVideoLinkList
          links={asVideoLinksArray(formData.socialHighlightPostLinks)}
          setLinks={(updated) =>
            setFormData((previous) => ({
              ...previous,
              socialHighlightPostLinks: updated,
            }))
          }
          placeholderPrefix="Social post"
          socialHighlights
        />
      </div>}

      {/* REVIEWS */}
      <MusicianReviewsEditor
        reviews={Array.isArray(formData.reviews) ? formData.reviews : []}
        setReviews={(updated) =>
          setFormData((previous) => ({
            ...previous,
            reviews:
              typeof updated === "function"
                ? updated(previous.reviews || [])
                : updated,
          }))
        }
      />

      {/* COVER MP3s */}
      <div className="mt-4">
        <label className="block font-semibold mb-1">Cover MP3s</label>
        <p className="text-sm text-gray-500">Add your cover recordings here.</p>

        {isUploadingMp3s && (
          <p className="text-xs text-gray-500 italic">Uploading MP3s...</p>
        )}

        <Mp3Uploader
          label="Cover MP3s"
          musician={formData}
          mp3s={coverMp3s}
          setMp3s={(updated) => {
            if (typeof updated === "function") {
              setCoverMp3s((prev) => {
                const result = updated(prev);
                handleSetCoverMp3s(result);
                return result;
              });
            } else {
              handleSetCoverMp3s(updated);
            }
          }}
        />
      </div>

      {/* ORIGINAL MP3s */}
      <div className="mt-4">
        <label className="block font-semibold mb-1">Original MP3s</label>
        <p className="text-sm text-gray-500">
          Add your original recordings here.
        </p>

        {isUploadingMp3s && (
          <p className="text-xs text-gray-500 italic">Uploading MP3s...</p>
        )}

        <Mp3Uploader
          label="Original MP3s"
          musician={formData}
          mp3s={originalMp3s}
          setMp3s={(updated) => {
            if (typeof updated === "function") {
              setOriginalMp3s((prev) => {
                const result = updated(prev);
                handleSetOriginalMp3s(result);
                return result;
              });
            } else {
              handleSetOriginalMp3s(updated);
            }
          }}
        />
      </div>

      {/* IMAGE CROPPER MODALS */}
      <ImageCropModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveCroppedImage}
        imageSrc={tempImage}
      />
      <ImageCropModal
        isOpen={coverModalOpen}
        onClose={() => setCoverModalOpen(false)}
        onSave={handleSaveCoverCroppedImage}
        imageSrc={tempCoverImage}
        aspect={16 / 9}
      />
    </div>
  );
};

export default DeputyStepOne;

/* ================================
   Helpers below (same file)
================================ */

function DirectVideoUploader({ musicianId, category }) {
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState("");
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [preferenceBusyId, setPreferenceBusyId] = useState("");
  const [message, setMessage] = useState("");

  const token = getStoredAuthToken();
  const headers = token ? { Authorization: `Bearer ${token}`, token } : {};

  const load = async () => {
    if (!musicianId || !token) return;
    try {
      const response = await fetch(`${backendUrl}/api/musician/${musicianId}/video-submissions`, { headers, credentials: "include" });
      const data = await response.json();
      if (response.ok) setItems((data.submissions || []).filter((item) => item.category === category));
    } catch {
      setMessage("Video status is temporarily unavailable.");
    }
  };

  useEffect(() => {
    load();
    const reloadLibrary = () => load();
    window.addEventListener("musician-video-library-updated", reloadLibrary);
    return () => window.removeEventListener("musician-video-library-updated", reloadLibrary);
  }, [musicianId, category]);

  const checkingIds = items.filter(item => item.status === "processing").map(item => item._id).join(",");
  useEffect(() => {
    if (!checkingIds || !token || !musicianId) return;
    const controller = new AbortController();
    let polling = false;
    const interval = setInterval(async () => {
      if (polling) return;
      polling = true;
      try {
        for (const id of checkingIds.split(",")) {
          const response = await fetch(`${backendUrl}/api/musician/${musicianId}/video-submissions/${id}/refresh`, {
            method: "POST", headers: { Authorization: `Bearer ${token}`, token }, credentials: "include", signal: controller.signal,
          });
          const data = await response.json();
          if (response.ok && data.submission && !controller.signal.aborted) setItems(previous => previous.map(item => item._id === id ? data.submission : item));
        }
      } catch { /* Keep the saved library available if status polling is interrupted. */ }
      finally { polling = false; }
    }, 20000);
    return () => { clearInterval(interval); controller.abort(); };
  }, [checkingIds, token, musicianId]);

  const uploadVideo = async () => {
    if (!file || !musicianId) return;
    setBusy(true);
    setMessage("Uploading securely…");
    try {
      const body = new FormData();
      body.append("video", file);
      body.append("category", category);
      body.append("title", title.trim());
      const response = await fetch(`${backendUrl}/api/musician/${musicianId}/video-submissions`, { method: "POST", headers, body, credentials: "include" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Upload failed");
      setFile(null);
      setTitle("");
      setMessage(`✓ ${file.name} uploaded successfully. It is saved in your video library and is now being checked.`);
      await load();
      window.dispatchEvent(new CustomEvent("musician-video-library-updated"));
    } catch (error) {
      setMessage(error.message || "Video upload failed");
    } finally {
      setBusy(false);
    }
  };

  const makePreferred = async (item) => {
    if (!musicianId || !item?._id || item.isPrimary) return;
    setPreferenceBusyId(item._id);
    setMessage("");
    try {
      const response = await fetch(
        `${backendUrl}/api/musician/${musicianId}/video-submissions/${item._id}/preferred`,
        { method: "PATCH", headers, credentials: "include" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not update your main video");
      setMessage("✓ Main video updated. Once approved, this will be the first video clients see.");
      await load();
      window.dispatchEvent(new CustomEvent("musician-video-library-updated"));
    } catch (error) {
      setMessage(error.message || "Could not update your main video");
    } finally {
      setPreferenceBusyId("");
    }
  };

  const statusLabel = (status) => ({
    processing: "Checking video",
    manual_required: "Needs TSC review",
    ready_for_review: "Awaiting final TSC check",
    publishing: "Publishing",
    published: "Published",
    rejected: "Clean replacement needed",
    failed: "Check failed",
  }[status] || status);

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
      <p className="text-sm font-semibold">Upload a clean video file</p>
      <p className="mt-1 text-xs text-gray-600">MP4, MOV or WebM, up to 100 MB. Do not include surnames, social handles, websites, phone numbers, email addresses or third-party branding.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Short description, e.g. Live soul set" className="rounded border bg-white px-3 py-2 text-sm" />
        <input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" onChange={(event) => setFile(event.target.files?.[0] || null)} className="rounded border bg-white p-2 text-sm" />
        <button type="button" disabled={!file || busy || !musicianId} onClick={uploadVideo} className="rounded bg-[#ff6667] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Uploading…" : "Upload video"}</button>
      </div>
      {message ? <p className={`mt-2 text-xs font-medium ${message.startsWith("✓") ? "text-green-700" : "text-gray-700"}`}>{message}</p> : null}
      <div className="mt-4 border-t border-gray-200 pt-3">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-semibold">Your saved video library</p>
          <p className="text-[11px] text-gray-500">Your main video appears first after approval.</p>
        </div>
        <p className="mt-1 text-xs text-gray-500">A thumbnail is generated from each video. You can upload your own below. Thumbnails must contain no text or branding.</p>
        {items.length ? (
          <div className="mt-2 space-y-2">
            {items.map((item) => (
              <div key={item._id} className={`rounded border bg-white px-3 py-3 text-xs ${item.isPrimary ? "border-[#ff6667] ring-1 ring-[#ff6667]/30" : "border-gray-200"}`}>
                <div className="grid items-start gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
                  <div><VideoSubmissionThumbnail musicianId={musicianId} item={item} /><p className="mt-1 text-[11px] text-gray-500">{item.thumbnailSource === "custom" ? "Custom thumbnail" : "Automatic thumbnail"}</p></div>
                  <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-medium">{item.suppliedTitle || item.originalName}</span>
                    {item.suppliedTitle && item.originalName ? <p className="mt-0.5 text-[11px] text-gray-500">{item.originalName}</p> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {item.isPrimary ? <span className="rounded-full bg-[#ff6667]/15 px-2 py-1 font-semibold text-[#b8383a]">Main video</span> : !["rejected", "failed"].includes(item.status) ? (
                      <button type="button" disabled={Boolean(preferenceBusyId)} onClick={() => makePreferred(item)} className="rounded border border-gray-300 px-2 py-1 font-medium hover:bg-gray-50 disabled:opacity-50">
                        {preferenceBusyId === item._id ? "Updating…" : "Make main video"}
                      </button>
                    ) : null}
                    <span className="rounded-full bg-gray-100 px-2 py-1">{statusLabel(item.status)}</span>
                  </div>
                </div>
                {item.moderationReason ? <p className="mt-2 text-gray-600">{item.moderationReason}</p> : null}
                <p className="mt-1 text-[11px] text-gray-400">Saved {new Date(item.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
                {item.thumbnailSource === "custom" ? <p className="mt-1 text-[11px] text-gray-500">{item.thumbnailReviewReason || "Custom thumbnail awaiting TSC review"}</p> : null}
                <VideoThumbnailUpload musicianId={musicianId} item={item} onChanged={updated => setItems(previous => previous.map(video => video._id === updated._id ? updated : video))} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="mt-2 rounded border border-dashed border-gray-300 bg-white px-3 py-3 text-xs text-gray-500">No saved videos yet. After a successful upload, it will remain listed here when you return.</p>}
      </div>
    </div>
  );
}

function SortableList({ files, setFiles, previewAltPrefix }) {
  const dragItem = useRef();
  const dragOverItem = useRef();

  const handleDragStart = (idx) => {
    dragItem.current = idx;
  };
  const handleDragEnter = (idx) => {
    dragOverItem.current = idx;
  };
  const handleDragEnd = () => {
    const _files = [...files];
    const dragged = _files.splice(dragItem.current, 1)[0];
    _files.splice(dragOverItem.current, 0, dragged);
    dragItem.current = null;
    dragOverItem.current = null;
    setFiles(_files);
  };
  const handleDelete = (idx) => {
    const _files = [...files];
    _files.splice(idx, 1);
    setFiles(_files);
  };

  return (
    <div className="flex gap-2 mt-2 flex-wrap">
      {files.map((file, idx) => {
        const url = file instanceof File ? URL.createObjectURL(file) : file;
        return (
          <div
            key={idx}
            className="relative cursor-move"
            draggable
            onDragStart={() => handleDragStart(idx)}
            onDragEnter={() => handleDragEnter(idx)}
            onDragEnd={handleDragEnd}
            onDragOver={(e) => e.preventDefault()}
          >
            <img
              src={cloudinaryImage(url, 160)}
              alt={`${previewAltPrefix} ${idx + 1}`}
              className="w-20 h-20 object-cover rounded"
              onLoad={(e) => {
                if (file instanceof File) URL.revokeObjectURL(e.target.src);
              }}
            />
            <button
              type="button"
              className="absolute top-0 right-0 bg-white text-black border border-gray-300 rounded-full w-5 h-5 flex items-center justify-center text-xs"
              onClick={() => handleDelete(idx)}
              tabIndex={-1}
            >
              ✕
            </button>
          </div>
        );
      })}
    </div>
  );
}

function SortableFileList({ files, setFiles }) {
  const dragItem = useRef();
  const dragOverItem = useRef();

  const normalizeFiles = (filesArr) =>
    filesArr.map((f) => {
      if (typeof f === "object" && f?.file instanceof File) return f;
      if (f instanceof File) return { file: f, title: "" };
      return { file: null, title: "" };
    });

  files = normalizeFiles(files);

  const handleDragStart = (idx) => {
    dragItem.current = idx;
  };
  const handleDragEnter = (idx) => {
    dragOverItem.current = idx;
  };
  const handleDragEnd = () => {
    const _files = [...files];
    const dragged = _files.splice(dragItem.current, 1)[0];
    _files.splice(dragOverItem.current, 0, dragged);
    dragItem.current = null;
    dragOverItem.current = null;
    setFiles(_files);
  };
  const handleDelete = (idx) => {
    const _files = [...files];
    _files.splice(idx, 1);
    setFiles(_files);
  };

  return (
    <ul className="mt-2 text-sm space-y-1">
      {files.map((entry, idx) => {
        const { file, title } = entry;
        return (
          <li
            key={idx}
            draggable
            onDragStart={() => handleDragStart(idx)}
            onDragEnter={() => handleDragEnter(idx)}
            onDragEnd={handleDragEnd}
            onDragOver={(e) => e.preventDefault()}
            className="flex items-center gap-2 border border-gray-200 px-2 py-1 rounded bg-white"
          >
            <img
              src={assets.reordering_icon}
              alt="Reorder"
              className="w-4 h-4 cursor-move"
            />
            <input
              type="text"
              className="border border-gray-300 rounded py-1 px-2 text-xs w-40"
              placeholder="Title"
              value={title || ""}
              onChange={(e) => {
                const updated = [...files];
                updated[idx] = { ...updated[idx], title: e.target.value };
                setFiles(updated);
              }}
            />
            <span className="truncate max-w-xs">
              {file?.name || "No file selected"}
            </span>
            <button
              type="button"
              onClick={() => handleDelete(idx)}
              className="text-sm text-red-500"
            >
              ✕
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const describeVideoLink = (raw = "") => {
  if (!raw) return null;
  let url;
  try { url = new URL(raw); } catch { return { tone: "red", text: "This does not look like a complete URL." }; }
  const host = url.hostname.toLowerCase();
  if (host.includes("drive.google.com") && url.pathname.includes("/folders/")) return { tone: "red", text: "Drive folder links cannot be analysed — choose an individual video file." };
  if (host.includes("drive.google.com")) return { tone: "blue", text: "Google Drive file: make sure anyone with the link can view and download it." };
  if (host.includes("youtube") || host === "youtu.be" || host.includes("vimeo") || host.includes("instagram") || host.includes("tiktok") || host.includes("facebook") || host === "fb.watch") return { tone: "amber", text: "This link will be displayed, but needs a manual content check." };
  if (/\.(mp4|mov|m4v|webm)(?:$|[?#])/i.test(raw) || host.includes("dropbox")) return { tone: "green", text: "This appears suitable for automated checking." };
  return { tone: "amber", text: "We can display this link, but it may need manual review unless it points directly to a video file." };
};

const describeSocialHighlight = (link) => {
  const validation = describeVideoLink(link.url);
  if (!validation || validation.tone === "red") return validation;
  if (link.moderationStatus === "approved") return link.mediaUrl || link.thumbnailUrl
    ? { tone: "green", text: "Approved social highlight." }
    : { tone: "amber", text: "Approved, but the image still needs saving. Open the musician’s review page to finish." };
  if (link.moderationStatus === "rejected") return { tone: "red", text: "Rejected social highlight. Replace the link and save to submit a new post for review." };
  return { tone: "amber", text: "Pending moderation. Save any changes, then review this highlight in Moderate Deputies." };
};

function SortableVideoLinkList({ links, setLinks, placeholderPrefix, googleDriveOnly = false, socialHighlights = false }) {
  const dragItem = useRef();
  const dragOverItem = useRef();

  const handleDragStart = (idx) => {
    dragItem.current = idx;
  };
  const handleDragEnter = (idx) => {
    dragOverItem.current = idx;
  };
  const handleDragEnd = () => {
    const _links = [...links];
    const dragged = _links.splice(dragItem.current, 1)[0];
    _links.splice(dragOverItem.current, 0, dragged);
    dragItem.current = null;
    dragOverItem.current = null;
    setLinks(_links);
  };
  const handleDelete = (idx) => {
    const _links = [...links];
    _links.splice(idx, 1);
    setLinks(_links);
  };
  const handleAdd = () => {
    setLinks([...(links || []), { url: "", title: "" }]);
  };
  const handleChange = (idx, field, value) => {
    const updated = [...links];
    if (socialHighlights && field === "url" && String(value).trim() !== String(updated[idx]?.url || "").trim()) {
      updated[idx] = { ...updated[idx], moderationStatus: "pending", moderatedAt: null, mediaUrl: "", thumbnailUrl: "", importedAt: null };
    }
    updated[idx] = { ...updated[idx], [field]: value };
    setLinks(updated);
  };

  const validateGoogleDriveUrl = (value) => {
    if (!value || !googleDriveOnly) return "";
    try {
      const parsed = new URL(value);
      if (!parsed.hostname.toLowerCase().includes("drive.google.com")) {
        return "Only an individual Google Drive video file is accepted here. Upload the file above instead of linking a personal video account.";
      }
      if (parsed.pathname.includes("/folders/")) {
        return "Choose one Google Drive video file, not a folder.";
      }
      return "";
    } catch {
      return "Enter the complete Google Drive sharing URL.";
    }
  };

  return (
    <div>
      {(links || []).map((link, idx) => {
        const driveError = validateGoogleDriveUrl(link.url);
        const hint = driveError ? { tone: "red", text: driveError } : socialHighlights ? describeSocialHighlight(link) : describeVideoLink(link.url);
        const toneClass = hint?.tone === "red" ? "text-red-700" : hint?.tone === "green" ? "text-green-700" : hint?.tone === "blue" ? "text-blue-700" : "text-amber-700";
        return <div
          key={idx}
          className="mb-3"
          draggable
          onDragStart={() => handleDragStart(idx)}
          onDragEnter={() => handleDragEnter(idx)}
          onDragEnd={handleDragEnd}
          onDragOver={(e) => e.preventDefault()}
        ><div className="flex items-center gap-2">
          <img
            src={assets.reordering_icon}
            alt="Reorder"
            className="w-4 h-4 cursor-move"
          />
          <input
            type="text"
            placeholder="Title"
            value={link.title || ""}
            onChange={(e) => handleChange(idx, "title", e.target.value)}
            onBlur={(e) => handleChange(idx, "title", e.target.value.trim())}
            className="border border-gray-300 rounded py-1.5 px-3.5 w-1/2"
          />
          <input
            type="text"
            placeholder={`${placeholderPrefix} Video URL`}
            value={link.url || ""}
            onChange={(e) => handleChange(idx, "url", e.target.value)}
            onBlur={(e) => handleChange(idx, "url", e.target.value.trim())}
            className="border border-gray-300 rounded py-1.5 px-3.5 w-full"
          />
          <button
            type="button"
            className="text-sm text-red-500"
            onClick={() => handleDelete(idx)}
          >
            ✕
          </button>
        </div>{hint && <p className={`ml-6 mt-1 text-xs ${toneClass}`}>{hint.text}</p>}</div>;
      })}
      <button
        type="button"
        className="text-sm text-blue-600 underline"
        onClick={handleAdd}
      >
        {googleDriveOnly ? "+ Add Google Drive video" : "+ Add Link"}
      </button>
    </div>
  );
}
