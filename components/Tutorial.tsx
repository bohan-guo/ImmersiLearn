import React, { useState } from 'react';

interface TutorialProps {
  isOpen: boolean;
  onClose: () => void;
}

const steps = [
  {
    title: 'Structure-aware exploration',
    description: 'Each prompt becomes a typed graph update with provenance, evidence, uncertainty, and version state.',
    marker: 'SKEG',
    action: 'Show gestures'
  },
  {
    title: 'Rotate the graph',
    description: 'Pinch your thumb and index finger, then move your hand to rotate the spatial knowledge graph.',
    marker: 'Rotate',
    action: 'Next'
  },
  {
    title: 'Zoom the space',
    description: 'Open your hand and move it vertically to zoom into or out of the knowledge space.',
    marker: 'Zoom',
    action: 'Next'
  },
  {
    title: 'Inspect nodes',
    description: 'Point at a node and pinch to focus it. The inspector shows type, confidence, rationale, and evidence.',
    marker: 'Inspect',
    action: 'Next'
  },
  {
    title: 'Re-enter prior states',
    description: 'Use versioned re-entry to restore previous knowledge states instead of only replaying chat history.',
    marker: 'Re-entry',
    action: 'Start'
  }
];

const Tutorial: React.FC<TutorialProps> = ({ isOpen, onClose }) => {
  const [currentStep, setCurrentStep] = useState(0);

  if (!isOpen) return null;

  const step = steps[currentStep];
  const isLastStep = currentStep === steps.length - 1;

  const handleNext = () => {
    if (isLastStep) {
      onClose();
      return;
    }
    setCurrentStep((value) => value + 1);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="relative mx-4 w-full max-w-lg rounded-lg border border-cyan-500/50 bg-slate-950 p-8 shadow-2xl">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded px-2 py-1 text-sm text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          Close
        </button>

        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full border border-cyan-400/40 bg-cyan-400/10 text-sm font-bold uppercase tracking-widest text-cyan-200">
          {step.marker}
        </div>
        <h2 className="text-center text-2xl font-bold text-cyan-300">{step.title}</h2>
        <p className="mt-4 text-center text-base leading-relaxed text-slate-200">{step.description}</p>

        <div className="mt-8 flex justify-center gap-2">
          {steps.map((item, index) => (
            <div
              key={item.title}
              className={`h-2 rounded-full transition-all ${index === currentStep ? 'w-7 bg-cyan-400' : 'w-2 bg-slate-600'}`}
            />
          ))}
        </div>

        <div className="mt-8 flex items-center justify-between">
          <button
            onClick={() => setCurrentStep((value) => Math.max(0, value - 1))}
            disabled={currentStep === 0}
            className="rounded bg-white/10 px-5 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs text-slate-500">
            {currentStep + 1} / {steps.length}
          </span>
          <button
            onClick={handleNext}
            className="rounded bg-cyan-500 px-5 py-2 text-sm font-semibold text-white transition hover:bg-cyan-400"
          >
            {isLastStep ? 'Start' : step.action}
          </button>
        </div>
      </div>
    </div>
  );
};

export default Tutorial;
