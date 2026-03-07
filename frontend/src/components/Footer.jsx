export default function Footer() {
  return (
    <footer className="bg-gray-900 text-gray-400 py-8 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold">A</span>
            </div>
            <span className="text-white font-semibold">AI CareerForge</span>
          </div>
          <p className="text-sm">
            &copy; {new Date().getFullYear()} AI CareerForge. Built with AI-powered intelligence.
          </p>
        </div>
      </div>
    </footer>
  );
}
