import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع في الواجهة.',
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-white/15 bg-[#0A0A0A] p-6 text-center space-y-4">
            <img
              src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
              alt="Damn It"
              className="h-14 w-14 rounded-xl object-cover border border-white/20 mx-auto"
            />
            <h1 className="font-display text-lg font-bold text-white">
              تعذر تحميل لوحة Damn It
            </h1>
            <p className="text-xs text-zinc-400 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black hover:bg-zinc-200"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
