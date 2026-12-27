const reasons = [
  { title: "Your password stays with Microsoft", text: "You sign in on Microsoft's own page. Hearth never sees your password, and your sign-in is kept encrypted on your computer." },
  { title: "No ads, no tracking", text: "Nothing you do in Hearth is sent to us. The privacy page lists every service it talks to." },
  { title: "Updates are checked", text: "Before Hearth installs an update, it makes sure the file arrived whole and unchanged." },
];

function Dialog({ step, title, children }: { step: string; title: string; children: React.ReactNode }) {
  return (
    <figure className="flex flex-col">
      <figcaption className="mb-3 flex items-center gap-3 text-stone-200">
        <span className="grid h-8 w-8 shrink-0 place-items-center bg-ember-500 font-pixel text-lg text-ink" aria-hidden="true">{step}</span>
        <span>{title}</span>
      </figcaption>
      <div aria-hidden="true" className="flex min-h-64 flex-1 flex-col bg-[#1561ad] p-5 text-sm text-white">
        {children}
      </div>
    </figure>
  );
}

const ring = "outline-3 outline-offset-4 outline-ember-400";

/** Why Windows warns about Hearth, and what to press. The two boxes are drawings of the Windows message. */
export function SafeInstall({ privacy, releases }: { privacy: string; releases: string }) {
  return (
    <div id="safe" className="mt-16 scroll-mt-24">
      <h3 className="font-pixel text-3xl font-bold text-ember-50">Is Hearth safe?</h3>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        {reasons.map(r => (
          <div key={r.title}>
            <h4 className="font-semibold text-ember-100">{r.title}</h4>
            <p className="mt-1 text-stone-400">{r.text}</p>
          </div>
        ))}
      </div>

      <h3 className="mt-14 font-pixel text-3xl font-bold text-ember-50">If Windows shows a blue warning</h3>
      <p className="mt-3 max-w-2xl text-stone-300">
        Windows shows this for new apps it doesn&apos;t know yet. Hearth is still small and doesn&apos;t have a paid
        signing certificate. If you downloaded it from this page, here is what to press:
      </p>
      <div className="mt-6 grid gap-8 md:grid-cols-2">
        <Dialog step="1" title="Press “More info”">
          <p className="text-xl">Windows protected your PC</p>
          <p className="mt-3">Microsoft Defender SmartScreen prevented an unrecognized app from starting. Running this app might put your PC at risk.</p>
          <p className="mt-3"><span className={`underline ${ring}`}>More info</span></p>
          <span className="ml-auto mt-auto border-2 border-white px-6 py-1.5">Don&apos;t run</span>
        </Dialog>
        <Dialog step="2" title="Check the name, then press “Run anyway”">
          <p className="text-xl">Windows protected your PC</p>
          <p className="mt-3">App: Hearth-Windows-Setup.exe<br />Publisher: Unknown publisher</p>
          <div className="mt-auto flex justify-end gap-4 pt-6">
            <span className={`border-2 border-white px-6 py-1.5 ${ring}`}>Run anyway</span>
            <span className="border-2 border-white px-6 py-1.5">Don&apos;t run</span>
          </div>
        </Dialog>
      </div>
      <p className="mt-6 max-w-2xl text-sm text-stone-400">
        Got the file from somewhere else? Delete it and download it here instead. You can compare its SHA-256 code with the
        one on the <a className="text-ember-300 underline" href={releases}>release page</a>, or read our{" "}
        <a className="text-ember-300 underline" href={privacy}>privacy page</a>.
      </p>
    </div>
  );
}
