import { useEffect, useRef, useState } from 'react';
import { Camera, ClipboardPaste, ImagePlus, RefreshCw, Video, X } from 'lucide-react';
import {
  cropThumbnailFromBox,
  preparePhotoForIdentify,
} from '../lib/imageUtils.js';
import CheckItemsPopup from '../components/CheckItemsPopup.jsx';

export default function ScanPage({ onGoToFoodList }) {
  const cameraInputRef = useRef(null);
  const uploadInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [identifying, setIdentifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastPrepared, setLastPrepared] = useState(null);
  const [foundItems, setFoundItems] = useState([]);
  const [popupOpen, setPopupOpen] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    return () => stopLiveCamera();
  }, []);

  useEffect(() => {
    function handleWindowPaste(e) {
      if (identifying || popupOpen) return;
      const items = Array.from(e.clipboardData?.items || []);
      const imageItem = items.find((item) => item.type.startsWith('image/'));
      const file = imageItem?.getAsFile() || e.clipboardData?.files?.[0];
      if (!file || !file.type.startsWith('image/')) return;

      e.preventDefault();
      processImageBlob(file);
    }

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [identifying, popupOpen]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  function stopLiveCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }

  async function startLiveCamera() {
    setErrorMsg('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        'Live camera preview is not supported in this browser. Use "Take photo" or "Upload photo" instead.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch (err) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setErrorMsg(
          'Camera permission was denied. Please allow camera access in your browser settings, or use "Upload photo".'
        );
      } else {
        setErrorMsg(
          'Could not open the live camera. You can still use "Take photo" or "Upload photo".'
        );
      }
    }
  }

  async function captureFromLiveVideo() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    const maxSide = 1024;
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    stopLiveCamera();
    const prepared = await preparePhotoForIdentify(canvas);
    await identifyPhoto(prepared);
  }

  async function processImageBlob(blob) {
    setErrorMsg('');
    try {
      const prepared = await preparePhotoForIdentify(blob);
      await identifyPhoto(prepared);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not process that photo.');
    }
  }

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processImageBlob(file);
  }

  async function handlePasteButton() {
    setErrorMsg('');
    if (!navigator.clipboard?.read) {
      setErrorMsg(
        'Clipboard button is not supported here. Press Cmd+V (or Ctrl+V) to paste an image directly.'
      );
      return;
    }
    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          await processImageBlob(blob);
          return;
        }
      }
      setErrorMsg(
        'No image found in your clipboard. Copy a food photo first, then click Paste photo or press Cmd+V / Ctrl+V.'
      );
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        setErrorMsg(
          'Clipboard permission was blocked. Press Cmd+V (or Ctrl+V) anywhere on this page to paste the image.'
        );
      } else {
        setErrorMsg(
          'Could not read from clipboard. Try pressing Cmd+V (or Ctrl+V) instead.'
        );
      }
    }
  }

  async function identifyPhoto(prepared) {
    setLastPrepared(prepared);
    setIdentifying(true);
    setErrorMsg('');

    try {
      let response;
      try {
        response = await fetch('/api/identify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: prepared.base64,
            mimeType: 'image/jpeg',
          }),
        });
      } catch {
        throw new Error(
          'Network problem: could not reach the server. Make sure "npm run dev:all" is running.'
        );
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data?.error || `Server problem (HTTP ${response.status}). Please retry.`
        );
      }

      const rawItems = Array.isArray(data?.items) ? data.items : [];
      if (rawItems.length === 0) {
        setErrorMsg(
          'No food items were found in that photo. Try getting closer with better lighting.'
        );
        return;
      }

      const enriched = await Promise.all(
        rawItems.map(async (item) => {
          const thumbnail = await cropThumbnailFromBox(
            prepared.dataUrl,
            item.box_2d,
            96
          );
          const confidence =
            typeof item.confidence === 'number' ? item.confidence : 1;
          return {
            name:
              confidence < 0.5 && !item.name
                ? 'Not sure'
                : item.name || 'Not sure',
            category: item.category,
            emoji: item.emoji || '🥗',
            confidence,
            estimatedShelfLifeDays: item.estimatedShelfLifeDays,
            thumbnail,
            source: 'camera',
          };
        })
      );

      setFoundItems(enriched);
      setPopupOpen(true);
    } catch (err) {
      setErrorMsg(err?.message || 'Something went wrong while identifying food.');
    } finally {
      setIdentifying(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rs-card p-6 text-center sm:p-8">
        <h1 className="text-2xl font-bold text-[#16181D]">Scan Food</h1>
        <p className="mt-1 text-sm text-[#5B6472]">
          Snap a photo of groceries or leftovers and Rasoi-Sakhi will identify them.
        </p>

        {/* Hidden file inputs */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Live camera preview (laptops / HTTPS) */}
        {cameraOpen && (
          <div className="mt-5 overflow-hidden rounded-[24px] bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-80 w-full object-cover"
            />
            <div className="flex items-center justify-center gap-3 bg-[#16181D] p-3">
              <button
                type="button"
                onClick={captureFromLiveVideo}
                disabled={identifying}
                className="cursor-pointer rounded-full bg-[#4C8DF6] px-6 py-2 text-sm font-semibold text-white transition hover:brightness-105"
              >
                Capture
              </button>
              <button
                type="button"
                onClick={stopLiveCamera}
                className="flex cursor-pointer items-center gap-1 rounded-full bg-[#3A414C] px-4 py-2 text-sm font-semibold text-white"
              >
                <X size={16} />
                Close
              </button>
            </div>
          </div>
        )}

        {/* Big round Take Photo button */}
        <div className="mt-7 flex flex-col items-center">
          <button
            type="button"
            disabled={identifying}
            onClick={() => cameraInputRef.current?.click()}
            className="flex h-36 w-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#4C8DF6] to-[#6B88F8] text-white shadow-[0_14px_30px_rgba(76,141,246,0.35)] transition active:scale-95 disabled:cursor-wait disabled:opacity-70"
          >
            <Camera size={36} strokeWidth={2} />
            <span className="text-sm font-bold">
              {identifying ? 'Scanning…' : 'Take photo'}
            </span>
          </button>

          {identifying && (
            <p className="mt-4 animate-pulse text-sm font-semibold text-[#4C8DF6]">
              Identifying your food...
            </p>
          )}
        </div>

        {/* Secondary buttons: Live preview (laptop) + Upload photo + Paste photo */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {!cameraOpen && (
            <button
              type="button"
              disabled={identifying}
              onClick={startLiveCamera}
              className="rs-pill-btn flex cursor-pointer items-center gap-2 px-5 py-2.5 text-sm text-[#16181D] transition hover:brightness-95"
            >
              <Video size={16} />
              Live camera
            </button>
          )}
          <button
            type="button"
            disabled={identifying}
            onClick={() => uploadInputRef.current?.click()}
            className="rs-pill-btn flex cursor-pointer items-center gap-2 px-5 py-2.5 text-sm text-[#16181D] transition hover:brightness-95"
          >
            <ImagePlus size={16} />
            Upload photo
          </button>
          <button
            type="button"
            disabled={identifying}
            onClick={handlePasteButton}
            className="rs-pill-btn flex cursor-pointer items-center gap-2 px-5 py-2.5 text-sm text-[#16181D] transition hover:brightness-95"
          >
            <ClipboardPaste size={16} />
            Paste photo
          </button>
        </div>

        <p className="mt-3 text-xs text-[#6B7280]">
          Tip: You can also paste an image directly with Cmd+V / Ctrl+V.
        </p>

        {/* Friendly error + Retry */}
        {errorMsg && (
          <div className="mt-5 rounded-2xl bg-[#FBE0E0] p-4 text-left text-sm text-[#B42318]">
            <p className="font-medium">{errorMsg}</p>
            {lastPrepared && (
              <button
                type="button"
                disabled={identifying}
                onClick={() => identifyPhoto(lastPrepared)}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#16181D] shadow-sm transition hover:brightness-95"
              >
                <RefreshCw size={13} />
                Retry
              </button>
            )}
          </div>
        )}
      </section>

      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit rounded-full bg-[#16181D]/90 px-5 py-2.5 text-xs font-semibold text-white shadow-lg"
        >
          {toast}
        </div>
      )}

      <CheckItemsPopup
        open={popupOpen}
        items={foundItems}
        onClose={() => setPopupOpen(false)}
        onGoToFoodList={() => {
          setPopupOpen(false);
          onGoToFoodList?.();
        }}
        onAddedToShopping={(count) =>
          setToast(`Added ${count} item${count === 1 ? '' : 's'} to shopping list.`)
        }
      />
    </div>
  );
}
