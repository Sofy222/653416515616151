import React, { useState, useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import WebApp from '@twa-dev/sdk';

// Components
import Header from './components/Header';
import DataInput from './components/DataInput';
import Results from './components/Results';
import SuccessStories from './components/SuccessStories';
import LoadingScreen from './components/LoadingScreen';

// Hooks
import { useTelegramWebApp } from './hooks/useTelegramWebApp';

function App() {
  const [currentStep, setCurrentStep] = useState('input'); // 'input', 'results', 'stories'
  const [analysisData, setAnalysisData] = useState(null);
  const [usps, setUsps] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Initialize Telegram Web App
  const { tgUser, tgTheme, isReady } = useTelegramWebApp();

  useEffect(() => {
    // Initialize Telegram WebApp
    if (WebApp) {
      WebApp.ready();
      WebApp.expand();
      
      // Set theme colors
      if (tgTheme) {
        document.documentElement.style.setProperty('--tg-theme-bg-color', tgTheme.bg_color || '#ffffff');
        document.documentElement.style.setProperty('--tg-theme-text-color', tgTheme.text_color || '#000000');
        document.documentElement.style.setProperty('--tg-theme-hint-color', tgTheme.hint_color || '#999999');
        document.documentElement.style.setProperty('--tg-theme-link-color', tgTheme.link_color || '#2481cc');
        document.documentElement.style.setProperty('--tg-theme-button-color', tgTheme.button_color || '#2481cc');
        document.documentElement.style.setProperty('--tg-theme-button-text-color', tgTheme.button_text_color || '#ffffff');
        document.documentElement.style.setProperty('--tg-theme-secondary-bg-color', tgTheme.secondary_bg_color || '#f1f1f1');
      }

      // Set viewport height
      const setViewportHeight = () => {
        const vh = WebApp.viewportHeight || window.innerHeight;
        const stableVh = WebApp.viewportStableHeight || window.innerHeight;
        document.documentElement.style.setProperty('--tg-viewport-height', `${vh}px`);
        document.documentElement.style.setProperty('--tg-viewport-stable-height', `${stableVh}px`);
      };

      setViewportHeight();
      WebApp.onEvent('viewportChanged', setViewportHeight);

      return () => {
        WebApp.offEvent('viewportChanged', setViewportHeight);
      };
    }
  }, [tgTheme]);

  const handleAnalysisComplete = (results) => {
    setAnalysisData(results.analysis);
    setUsps(results.usps);
    setCurrentStep('results');
    setError(null);
  };

  const handleError = (errorMessage) => {
    setError(errorMessage);
    setIsLoading(false);
  };

  const handleBackToInput = () => {
    setCurrentStep('input');
    setAnalysisData(null);
    setUsps([]);
    setError(null);
  };

  const handleViewStories = () => {
    setCurrentStep('stories');
  };

  const handleBackToResults = () => {
    setCurrentStep('results');
  };

  if (!isReady) {
    return <LoadingScreen message="Initializing Telegram Mini App..." />;
  }

  return (
    <div className="min-h-tg-viewport-stable bg-tg-bg text-tg-text font-system">
      <div className="container mx-auto px-4 py-6 max-w-md">
        <Header 
          user={tgUser}
          currentStep={currentStep}
          onBackToInput={handleBackToInput}
          onViewStories={handleViewStories}
          onBackToResults={handleBackToResults}
        />

        {error && (
          <div className="error-message animate-fade-in">
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
              <span>{error}</span>
            </div>
          </div>
        )}

        <main className="animate-fade-in">
          {currentStep === 'input' && (
            <DataInput
              onAnalysisComplete={handleAnalysisComplete}
              onError={handleError}
              isLoading={isLoading}
              setIsLoading={setIsLoading}
            />
          )}

          {currentStep === 'results' && (
            <Results
              usps={usps}
              analysisData={analysisData}
              onRegenerateUSPs={(newUsps) => setUsps(newUsps)}
              onError={handleError}
              isLoading={isLoading}
              setIsLoading={setIsLoading}
            />
          )}

          {currentStep === 'stories' && (
            <SuccessStories
              onError={handleError}
            />
          )}
        </main>

        {/* Loading overlay */}
        {isLoading && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-tg-bg rounded-lg p-6 max-w-sm mx-4 text-center">
              <div className="animate-spin w-8 h-8 border-3 border-tg-button border-t-transparent rounded-full mx-auto mb-4"></div>
              <p className="text-tg-text">Processing your data...</p>
              <p className="text-tg-hint text-sm mt-2">This may take a few moments</p>
            </div>
          </div>
        )}
      </div>

      {/* Toast notifications */}
      <Toaster
        position="top-center"
        toastOptions={{
          duration: 4000,
          style: {
            background: 'var(--tg-theme-secondary-bg-color)',
            color: 'var(--tg-theme-text-color)',
            border: '1px solid var(--tg-theme-hint-color)',
          },
          success: {
            iconTheme: {
              primary: '#10b981',
              secondary: 'var(--tg-theme-button-text-color)',
            },
          },
          error: {
            iconTheme: {
              primary: '#ef4444',
              secondary: 'var(--tg-theme-button-text-color)',
            },
          },
        }}
      />
    </div>
  );
}

export default App;