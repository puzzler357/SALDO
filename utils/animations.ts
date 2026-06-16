/**
 * Animation Utilities
 * 
 * Provides reusable animation classes and utilities for consistent UI animations.
 */

/**
 * Tailwind animation classes for common UI patterns
 */
export const animations = {
  // Fade animations
  fadeIn: 'animate-in fade-in duration-200',
  fadeOut: 'animate-out fade-out duration-200',
  
  // Slide animations
  slideInFromTop: 'animate-in slide-in-from-top-4 duration-300',
  slideInFromBottom: 'animate-in slide-in-from-bottom-4 duration-300',
  slideInFromLeft: 'animate-in slide-in-from-left-4 duration-300',
  slideInFromRight: 'animate-in slide-in-from-right-4 duration-300',
  
  slideOutToTop: 'animate-out slide-out-to-top-4 duration-200',
  slideOutToBottom: 'animate-out slide-out-to-bottom-4 duration-200',
  slideOutToLeft: 'animate-out slide-out-to-left-4 duration-200',
  slideOutToRight: 'animate-out slide-out-to-right-4 duration-200',
  
  // Scale animations
  scaleIn: 'animate-in zoom-in-95 duration-200',
  scaleOut: 'animate-out zoom-out-95 duration-200',
  
  // Combined animations
  popIn: 'animate-in fade-in zoom-in-95 duration-200',
  popOut: 'animate-out fade-out zoom-out-95 duration-100',
  
  // Rotation
  spin: 'animate-spin',
  
  // Bounce
  bounce: 'animate-bounce',
  
  // Pulse
  pulse: 'animate-pulse',
  
  // Custom delays
  delay100: 'delay-100',
  delay200: 'delay-200',
  delay300: 'delay-300',
  delay500: 'delay-500',
};

/**
 * Page transition classes
 */
export const pageTransitions = {
  enter: 'animate-in fade-in slide-in-from-bottom-2 duration-300',
  exit: 'animate-out fade-out slide-out-to-top-2 duration-200',
};

/**
 * Modal transition classes
 */
export const modalTransitions = {
  backdrop: {
    enter: 'animate-in fade-in duration-200',
    exit: 'animate-out fade-out duration-200',
  },
  content: {
    enter: 'animate-in fade-in zoom-in-95 slide-in-from-bottom-4 duration-300',
    exit: 'animate-out fade-out zoom-out-95 slide-out-to-bottom-4 duration-200',
  },
};

/**
 * List item stagger animation
 */
export function getStaggerDelay(index: number, delayMs: number = 50): string {
  return `style="animation-delay: ${index * delayMs}ms"`;
}

/**
 * Micro-interaction classes
 */
export const microInteractions = {
  // Button press effect
  buttonPress: 'active:scale-95 transition-transform duration-100',
  
  // Hover lift
  hoverLift: 'hover:-translate-y-0.5 transition-transform duration-200',
  
  // Hover scale
  hoverScale: 'hover:scale-105 transition-transform duration-200',
  
  // Card hover
  cardHover: 'hover:shadow-lg hover:-translate-y-1 transition-all duration-200',
  
  // Icon hover
  iconHover: 'hover:text-[var(--iris)] transition-colors duration-150',
  
  // Fade hover
  fadeHover: 'hover:opacity-80 transition-opacity duration-150',
  
  // Glow on hover
  glowHover: 'hover:shadow-primary/20 hover:shadow-lg transition-shadow duration-200',
};

/**
 * Loading skeleton animation
 */
export const skeletonAnimation = 'animate-pulse bg-gradient-to-r from-light-hover via-light-border to-light-hover dark:from-dark-hover dark:via-dark-border dark:to-dark-hover';

/**
 * Success/Error state animations
 */
export const stateAnimations = {
  success: 'animate-in zoom-in-50 duration-300',
  error: 'animate-in shake duration-300',
  loading: 'animate-spin',
};

/**
 * Expand/Collapse animation
 */
export function expandCollapse(isExpanded: boolean): string {
  return isExpanded
    ? 'animate-in fade-in slide-in-from-top-2 duration-300'
    : 'animate-out fade-out slide-out-to-top-2 duration-200';
}

/**
 * Smooth scroll to element
 */
export function smoothScrollTo(element: HTMLElement | null, offset: number = 0): void {
  if (!element) return;
  
  const y = element.getBoundingClientRect().top + window.pageYOffset - offset;
  
  window.scrollTo({
    top: y,
    behavior: 'smooth',
  });
}

/**
 * Smooth scroll to top
 */
export function smoothScrollToTop(): void {
  window.scrollTo({
    top: 0,
    behavior: 'smooth',
  });
}

/**
 * Add spring animation to element
 */
export function addSpringAnimation(element: HTMLElement): void {
  element.style.transition = 'all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55)';
}

/**
 * Trigger confetti animation (for celebrations)
 */
export function triggerConfetti(): void {
  // Simple confetti effect using DOM elements
  const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8'];
  const confettiCount = 50;
  
  for (let i = 0; i < confettiCount; i++) {
    const confetti = document.createElement('div');
    confetti.style.position = 'fixed';
    confetti.style.width = '10px';
    confetti.style.height = '10px';
    confetti.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
    confetti.style.left = Math.random() * window.innerWidth + 'px';
    confetti.style.top = '-10px';
    confetti.style.opacity = '1';
    confetti.style.transform = `rotate(${Math.random() * 360}deg)`;
    confetti.style.transition = 'all 3s ease-out';
    confetti.style.borderRadius = Math.random() > 0.5 ? '50%' : '0';
    confetti.style.zIndex = '9999';
    confetti.style.pointerEvents = 'none';
    
    document.body.appendChild(confetti);
    
    // Animate
    requestAnimationFrame(() => {
      confetti.style.top = window.innerHeight + 'px';
      confetti.style.left = (parseFloat(confetti.style.left) + (Math.random() - 0.5) * 200) + 'px';
      confetti.style.opacity = '0';
      confetti.style.transform = `rotate(${Math.random() * 720}deg)`;
    });
    
    // Remove after animation
    setTimeout(() => {
      document.body.removeChild(confetti);
    }, 3000);
  }
}

/**
 * CSS keyframes for custom animations
 */
export const customKeyframes = `
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  10%, 30%, 50%, 70%, 90% { transform: translateX(-5px); }
  20%, 40%, 60%, 80% { transform: translateX(5px); }
}

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}

@keyframes glow {
  0%, 100% { box-shadow: 0 0 5px rgba(66, 153, 225, 0.5); }
  50% { box-shadow: 0 0 20px rgba(66, 153, 225, 0.8); }
}

@keyframes slideInUp {
  from { transform: translateY(20px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}

@keyframes progressBar {
  0% { transform: scaleX(0); transform-origin: left; }
  100% { transform: scaleX(1); transform-origin: left; }
}
`;
