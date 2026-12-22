import { useEffect, useRef, useState } from 'react';
import { Phone } from 'lucide-react';
import FEATURES from '../config/features';
import './StickyCallButton.css';

/**
 * StickyCallButton — floating "Call Now" button shown only on mobile
 * (CSS-gated to ≤768px). Tap = open the dialer.
 *
 * Position behaviour: starts at bottom (initial page load). As soon as
 * the user scrolls UPWARD (toward the page top), the button moves to
 * the TOP of the viewport. This avoids the bottom thumb-scroll zone
 * where misclicks happen. When the user scrolls down again it returns
 * to the bottom.
 */
const PHONE = '519-617-7214';

export default function StickyCallButton({ alwaysVisible = false }) {
  // Defaults to bottom; the button moves to the TOP as soon as the
  // page has been scrolled away from the very top. Reason: the
  // bottom-right thumb-zone causes accidental taps and covers
  // page content while scrolling. Only at the very top of the
  // page — where there's nothing to scroll *up* to anyway — does
  // it sit at the bottom so it doesn't overlap the hero.
  const [pinTop, setPinTop] = useState(
    typeof window !== 'undefined' && window.scrollY > 50
  );
  // Hide the button while the Testimonials section is prominently visible.
  // On the review carousel the button would otherwise overlap the compact
  // cards; the user can still reach the dialer by scrolling past it.
  const [hideForSection, setHideForSection] = useState(false);
  const lastY = useRef(typeof window !== 'undefined' ? window.scrollY : 0);

  useEffect(() => {
    const onScroll = () => {
      setPinTop(window.scrollY > 50);
      lastY.current = window.scrollY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    // Observe when the reviews section occupies the middle band of the
    // viewport. rootMargin shrinks the detection zone to the middle 50%,
    // so the button hides when the reviews dominate what the user sees
    // and reappears as soon as they scroll beyond the section.
    // Re-tries until the testimonials node exists (component mounts async).
    let io = null;
    const attach = () => {
      const target = document.getElementById('testimonials');
      if (!target) return false;
      io = new IntersectionObserver(
        ([entry]) => setHideForSection(entry.isIntersecting),
        { rootMargin: '-25% 0px -25% 0px', threshold: 0 }
      );
      io.observe(target);
      return true;
    };
    if (!attach()) {
      const timer = setInterval(() => { if (attach()) clearInterval(timer); }, 400);
      return () => { clearInterval(timer); io?.disconnect(); };
    }
    return () => io?.disconnect();
  }, []);

  // alwaysVisible overrides the feature toggle — used inside /admin
  // where the call button must never be hidden.
  if (!alwaysVisible && !FEATURES.STICKY_CALL_BUTTON) return null;

  return (
    <a
      href={`tel:${PHONE}`}
      className={
        `sticky-call${pinTop ? ' pin-top' : ''}` +
        `${alwaysVisible ? ' always-visible' : ''}` +
        `${hideForSection && !alwaysVisible ? ' is-hidden' : ''}`
      }
      aria-label={`Call Mobile Auto Repair at ${PHONE}`}
      aria-hidden={hideForSection && !alwaysVisible ? 'true' : undefined}
    >
      <Phone className="sticky-call-icon" />
      <span className="sticky-call-label">Call Now</span>
    </a>
  );
}
