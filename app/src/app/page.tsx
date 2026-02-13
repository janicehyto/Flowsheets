import DocumentUploader from "@/components/DocumentUploader";

export default function Home() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600">
              <svg
                className="h-5 w-5 text-white"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m5.231 13.481L15 17.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v16.5c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Zm3.75 11.625a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z"
                />
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-semibold">MADE</h1>
              <p className="text-xs text-text-muted">Clinical Document Gap Analysis</p>
            </div>
          </div>
          <nav className="flex items-center gap-6 text-sm">
            <a href="#" className="font-medium text-foreground">Upload</a>
            <a href="#" className="text-text-muted hover:text-foreground">Queue</a>
            <a href="#" className="text-text-muted hover:text-foreground">Reports</a>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="mb-6">
          <h2 className="text-xl font-semibold">Document Processing</h2>
          <p className="text-sm text-text-muted mt-1">
            Upload clinical documents for AI-powered classification and field extraction.
          </p>
        </div>

        <DocumentUploader />
      </main>
    </div>
  );
}
