/** Browser and phone fallbacks for handing a file to the user. */
export async function shareOrDownload(name: string, bytes: Uint8Array, mime: string): Promise<boolean> {
  const file = new File([bytes as BlobPart], name, { type: mime });
  // iPhone / iPad: the share sheet offers Save to Files, AirDrop, Mail, Word and so on.
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return true;
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
