import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useNavigate } from "react-router";
import { usePageTitle } from "../components/usePageTitle";
import { api, errorMessage, HttpError } from "../lib/api";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;
const WRONG_TYPE = "This file isn't a JPEG, PNG or WebP image. Choose a photo in one of those formats.";
const TOO_BIG = "This image is over 10 MB. Choose a smaller one, or take the photo at a lower resolution.";

function scanError(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 415) return WRONG_TYPE;
    if (error.status === 413) return TOO_BIG;
    if (error.status === 422) return "No text found in this image. Lay the receipt flat in good light, fill the frame, and take the photo again.";
  }
  return errorMessage(error);
}

export function UploadPage() {
  usePageTitle("Scan a receipt");
  const navigate = useNavigate();
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const scan = useRef<AbortController | null>(null);

  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);
  useEffect(() => () => scan.current?.abort(), []);
  useEffect(() => {
    // A drop that misses the target would otherwise replace the app with the image.
    const ignore = (event: Event) => event.preventDefault();
    window.addEventListener("dragover", ignore);
    window.addEventListener("drop", ignore);
    return () => {
      window.removeEventListener("dragover", ignore);
      window.removeEventListener("drop", ignore);
    };
  }, []);

  function choose(file: File | undefined) {
    if (!file || scanning) return;
    if (!TYPES.includes(file.type)) return setError(WRONG_TYPE);
    if (file.size > MAX_BYTES) return setError(TOO_BIG);
    setError(null);
    setImage({ file, url: URL.createObjectURL(file) });
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    choose(event.target.files?.[0]);
    event.target.value = ""; // lets the same file be chosen again
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  }

  async function start() {
    if (!image) return;
    const controller = new AbortController();
    scan.current = controller;
    setScanning(true);
    setError(null);
    try {
      const { receipt } = await api.scan(image.file, controller.signal);
      if (!controller.signal.aborted) navigate(`/receipts/${receipt.id}`);
    } catch (reason) {
      if (controller.signal.aborted) return;
      setError(scanError(reason));
      setScanning(false);
    }
  }

  function cancel() {
    scan.current?.abort();
    setScanning(false);
  }

  return (
    <>
      <div className="page-head"><h1>Scan a receipt</h1></div>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <input ref={picker} hidden type="file" accept={TYPES.join(",")} aria-label="Receipt image" onChange={onPick} />
      <input ref={camera} hidden type="file" accept={TYPES.join(",")} capture="environment" aria-label="Receipt photo" onChange={onPick} />

      <div
        className={`drop${dragging ? " is-over" : ""}${image ? " has-image" : ""}`}
        onDragOver={(e) => { e.preventDefault(); if (!scanning) setDragging(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
        onDrop={onDrop}
      >
        {image ? (
          <>
            <div className={scanning ? "preview is-scanning" : "preview"}>
              <img src={image.url} alt="Preview of the chosen receipt" />
            </div>
            <div className="drop-side">
              {scanning ? (
                <>
                  <div role="status">
                    <h2>Reading the receipt…</h2>
                    <p>This usually takes a few seconds. You can check everything on the next screen.</p>
                  </div>
                  <progress aria-label="Reading the receipt" />
                  <div className="actions"><button type="button" className="button" onClick={cancel}>Cancel</button></div>
                </>
              ) : (
                <>
                  <h2>Is every line readable?</h2>
                  <p>The whole receipt should be in the picture, sharp and without glare.</p>
                  <div className="actions">
                    <button type="button" className="button button-primary" onClick={start}>Scan receipt</button>
                    <button type="button" className="button" onClick={() => picker.current?.click()}>Choose another</button>
                    <button type="button" className="button touch-only" onClick={() => camera.current?.click()}>Retake photo</button>
                  </div>
                </>
              )}
            </div>
          </>
        ) : (
          <div className="drop-empty">
            <h2 className="mouse-only">Drop a photo of the receipt here</h2>
            <h2 className="touch-only">Add a photo of the receipt</h2>
            <p>JPEG, PNG or WebP, up to 10 MB.</p>
            <div className="actions">
              <button type="button" className="button button-primary touch-only" onClick={() => camera.current?.click()}>Take a photo</button>
              <button type="button" className="button button-file" onClick={() => picker.current?.click()}>Choose a file</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
