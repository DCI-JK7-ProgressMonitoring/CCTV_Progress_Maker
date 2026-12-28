import { Camera, CloudUpload, FileSpreadsheet, Layers } from 'lucide-react';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
}: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            CCTV Progress Marker
          </div>
          <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            Penyimpanan Google Drive
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10 md:py-16">
        <div className="max-w-5xl w-full grid grid-cols-1 md:grid-cols-12 gap-10 md:gap-16 items-center">
          <div className="md:col-span-7 space-y-6">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-[-0.025em] text-slate-900 leading-[1.15] [text-wrap:balance]">
              Tandai progres CCTV langsung di Google Drive Anda
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Buka denah layout JPG, PNG, atau PDF, tandai status setiap titik kamera serta jalur kabel, dan biarkan setiap perubahan tersimpan otomatis ke folder khusus di Google Drive Anda.
            </p>

            <div className="pt-2 space-y-3">
              <button
                type="button"
                className="gsi-material-button"
                onClick={onSignIn}
                disabled={isSigningIn}
                aria-label="Sign in with Google"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon" aria-hidden="true">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      className="w-5 h-5 block"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  </div>
                  <span>{isSigningIn ? 'Menghubungkan…' : 'Sign in with Google'}</span>
                </div>
              </button>

              {notice && (
                <p
                  role="alert"
                  className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5 max-w-md"
                >
                  {notice}
                </p>
              )}

              <p className="text-xs text-slate-500 max-w-md leading-relaxed">
                Aplikasi hanya mengakses file proyek yang dibuat di folder <span className="font-medium text-slate-700">CCTV Progress Marker</span> pada Google Drive Anda.
              </p>
            </div>
          </div>

          <div className="md:col-span-5 border-t md:border-t-0 md:border-l border-slate-200 pt-7 md:pt-0 md:pl-12 space-y-5">
            <div className="flex items-start gap-3.5">
              <CloudUpload className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Simpan otomatis online</h2>
                <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                  Setiap edit titik, kabel, dan rekap otomatis diperbarui di Google Drive.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <Camera className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">6 tahap status kumulatif</h2>
                <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                  Lacak progres dari Not Progress hingga Kamera Terpasang beserta deteksi label OCR.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <Layers className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Multi-layout & PDF CAD</h2>
                <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                  Kelola banyak lantai atau zona dengan gambar layout beresolusi tinggi.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <FileSpreadsheet className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Export JPG 600 DPI & Excel</h2>
                <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                  Unduh gambar cetak vektor tajam (A4–A0) dan tabel rekap CSV kapan saja.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
