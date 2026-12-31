import { useEffect, useRef, useState } from 'react';
import { Star, Quote } from 'lucide-react';
import { supabase } from '../lib/supabase';
import FEATURES from '../config/features';
import './Testimonials.css';

const SERVICE_LABELS = {
  diagnose:  'Diagnostics',
  reparatur: 'Repair',
  tuning:    'ECU Tuning',
  wartung:   'Maintenance',
  sonstiges: 'Other',
};

function StarRating({ value, size = 16 }) {
  return (
    <span className="t-stars" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map(n => (
        <Star
          key={n}
          size={size}
          fill={n <= value ? 'currentColor' : 'none'}
          strokeWidth={1.5}
        />
      ))}
    </span>
  );
}

/* Official Google "G" mark (public brand asset colors). */
function GoogleGIcon({ size = 14 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );
}

function formatRelative(dateStr) {
  const d = new Date(dateStr);
  const now = new Date();
  const days = Math.floor((now - d) / (1000 * 60 * 60 * 24));
  if (days === 0)   return 'Today';
  if (days === 1)   return 'Yesterday';
  if (days < 7)     return `${days} days ago`;
  if (days < 30)    return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365)   return `${Math.floor(days / 30)} months ago`;
  return `${Math.floor(days / 365)} years ago`;
}

export default function Testimonials() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const sectionRef    = useRef(null);
  const trackRef      = useRef(null);
  const autoplayRef   = useRef(null);
  const pausedRef     = useRef(false);
  const resumeRef     = useRef(null);

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from('reviews')
        .select('id, customer_name, rating, comment, vehicle, service_type, created_at, photo_urls, source, owner_reply, owner_reply_at')
        .eq('status', 'approved')
        .order('created_at', { ascending: false });
      if (error) {
        console.error('[Testimonials] Failed to load reviews:', error);
      }
      setReviews(data ?? []);
      setLoading(false);
    }
    load();
  }, []);

  // If the user arrived on the homepage via a #testimonials hash link
  // (e.g. from /faq → Reviews in navbar), the browser's native scroll
  // happens BEFORE this section finishes loading from Supabase and the
  // <section id="testimonials"> doesn't exist yet. After the data is
  // in and the section is mounted, scroll it into view ourselves.
  useEffect(() => {
    if (loading) return;
    if (window.location.hash !== '#testimonials') return;
    if (!sectionRef.current) return;
    // Defer one frame so the section's reveal animation has time to
    // start before the scroll lands.
    requestAnimationFrame(() => {
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [loading]);

  // Re-attach scroll-reveal observer for elements rendered AFTER the page's
  // top-level observer ran. The Home page sets up its IntersectionObserver
  // synchronously on mount, but this section's elements are added later
  // (after the async fetch), so the original observer never sees them.
  // Without this they stay at opacity:0 forever — invisible empty space.
  useEffect(() => {
    if (loading || !sectionRef.current) return;
    const targets = sectionRef.current.querySelectorAll('[data-reveal]');
    if (!('IntersectionObserver' in window)) {
      targets.forEach(t => t.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -60px 0px' }
    );
    targets.forEach(t => io.observe(t));
    return () => io.disconnect();
  }, [loading, reviews]);

  /* Autoplay for the review track: scroll one card to the right every 5s.
     Paused while the user touches / hovers; resumes 2s after they release.
     Loops back to the start once the end is reached. */
  useEffect(() => {
    if (loading || reviews.length <= 1) return;
    const track = trackRef.current;
    if (!track) return;
    const step = () => {
      if (pausedRef.current) return;
      const card = track.querySelector('.t-card');
      if (!card) return;
      const gap     = parseFloat(getComputedStyle(track).gap) || 0;
      const stride  = card.getBoundingClientRect().width + gap;
      const maxScroll = track.scrollWidth - track.clientWidth;
      const nearEnd = track.scrollLeft + stride > maxScroll + 1;
      track.scrollTo({
        left:     nearEnd ? 0 : track.scrollLeft + stride,
        behavior: 'smooth',
      });
    };
    autoplayRef.current = setInterval(step, 5000);
    return () => clearInterval(autoplayRef.current);
  }, [loading, reviews.length]);

  /* Keep the pager dots in sync with free-scroll + autoplay position. */
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const onScroll = () => {
      const card = track.querySelector('.t-card');
      if (!card) return;
      const gap    = parseFloat(getComputedStyle(track).gap) || 0;
      const stride = card.getBoundingClientRect().width + gap;
      if (stride <= 0) return;
      setActiveIndex(Math.round(track.scrollLeft / stride));
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => track.removeEventListener('scroll', onScroll);
  }, [reviews.length]);

  const pauseAutoplay = () => {
    pausedRef.current = true;
    if (resumeRef.current) clearTimeout(resumeRef.current);
  };
  const resumeAutoplaySoon = () => {
    if (resumeRef.current) clearTimeout(resumeRef.current);
    resumeRef.current = setTimeout(() => { pausedRef.current = false; }, 2000);
  };
  const scrollToIndex = (i) => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector('.t-card');
    if (!card) return;
    const gap    = parseFloat(getComputedStyle(track).gap) || 0;
    const stride = card.getBoundingClientRect().width + gap;
    track.scrollTo({ left: i * stride, behavior: 'smooth' });
    pauseAutoplay();
    resumeAutoplaySoon();
  };

  // While loading, render nothing (avoid flash of empty state)
  if (loading) return null;

  // Empty state — no reviews yet but we still want a visible "leave a review"
  // entry point on the homepage so customers can submit feedback.
  if (reviews.length === 0) {
    return (
      <section className="testimonials testimonials-empty section" id="testimonials" ref={sectionRef}>
        <div className="container">
          <header className="testimonials-header" data-reveal>
            <span className="subtitle accent-line">Reviews</span>
            <h2 className="title">Share Your <span className="title-accent">Experience.</span></h2>
            <p className="t-empty-sub">
              Recent customer? Help others find us by leaving a quick review.
              It only takes a minute.
            </p>
          </header>

          <div className="t-cta-row t-empty-cta" data-reveal>
            <a href="/review" className="btn btn-primary btn-arrow">
              Leave a Review
              <span className="btn-arrow-icon">→</span>
            </a>
          </div>
        </div>
      </section>
    );
  }

  const avgRating = (
    reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
  ).toFixed(1);

  return (
    <section className="testimonials section" id="testimonials" ref={sectionRef}>
      <div className="container">
        <header className="testimonials-header" data-reveal>
          <span className="subtitle accent-line">Reviews</span>
          <h2 className="title">What Our <span className="title-accent">Clients Say.</span></h2>

          <div className="t-summary">
            <span className="t-avg">{avgRating}</span>
            <StarRating value={Math.round(avgRating)} size={18} />
          </div>
        </header>

        <div
          className="t-track"
          ref={trackRef}
          onTouchStart={pauseAutoplay}
          onTouchEnd={resumeAutoplaySoon}
          onTouchCancel={resumeAutoplaySoon}
          onMouseEnter={pauseAutoplay}
          onMouseLeave={resumeAutoplaySoon}
          role="region"
          aria-label="Customer reviews — swipe to navigate"
          aria-roledescription="carousel"
        >
          {reviews.map((r) => (
            <article key={r.id} className="t-card">
              {/* Google badge centered above the card content for google-sourced
                  reviews; website reviews get a small quote glyph in the same slot. */}
              <div className="t-card-top">
                {r.source === 'google' ? (
                  <span className="t-google-badge" title="Verified Google Review">
                    <GoogleGIcon size={13} />
                    Verified Google Review
                  </span>
                ) : (
                  <Quote className="t-quote-icon-inline" />
                )}
              </div>
              <StarRating value={r.rating} />

              {/* Scrollable comment area with a thin visible scrollbar for
                  long reviews. Page scrolling is untouched — wheel events
                  bubble normally, so scrolling past the end of the comment
                  continues down the page. Owner reply, when present, lives
                  INSIDE the same scroll area so long replies don't blow out
                  the card height. */}
              <div className="t-comment-scroll">
                <p className="t-comment">{r.comment}</p>

                {FEATURES.SHOW_REVIEW_PHOTOS && r.photo_urls?.length > 0 && (
                  <div className="t-photos">
                    {r.photo_urls.map((url, j) => (
                      <button
                        key={j}
                        type="button"
                        className="t-photo-thumb"
                        onClick={() => setLightboxUrl(url)}
                        aria-label={`View photo ${j + 1}`}
                      >
                        <img src={url} alt={`Review photo ${j + 1}`} loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}

                {r.owner_reply && (
                  <div className="t-owner-reply">
                    <div className="t-owner-reply-head">
                      <span className="t-owner-reply-label">Response from the owner</span>
                      {r.owner_reply_at && (
                        <span className="t-owner-reply-date">
                          {formatRelative(r.owner_reply_at)}
                        </span>
                      )}
                    </div>
                    <p className="t-owner-reply-body">{r.owner_reply}</p>
                  </div>
                )}
              </div>

              <div className="t-meta">
                <span className="t-name">{r.customer_name}</span>
                <span className="t-info">
                  {r.vehicle && <>{r.vehicle} · </>}
                  {r.service_type && SERVICE_LABELS[r.service_type] && (
                    <>{SERVICE_LABELS[r.service_type]} · </>
                  )}
                  {formatRelative(r.created_at)}
                </span>
              </div>
            </article>
          ))}
        </div>

        {reviews.length > 1 && (
          <div className="t-pager-dots" role="tablist" aria-label="Review position">
            {reviews.map((r, i) => (
              <button
                key={r.id}
                type="button"
                className={`t-pager-dot${i === activeIndex ? ' is-active' : ''}`}
                onClick={() => scrollToIndex(i)}
                aria-label={`Go to review ${i + 1}`}
                aria-current={i === activeIndex ? 'true' : undefined}
              />
            ))}
          </div>
        )}

        <div className="t-cta-row" data-reveal>
          <p className="t-cta-text">Was your experience worth sharing?</p>
          <a href="/review" className="btn btn-ghost">
            Leave a Review →
          </a>
        </div>
      </div>

      {/* Lightbox — fullscreen view of clicked review photo */}
      {lightboxUrl && (
        <div
          className="t-lightbox"
          onClick={() => setLightboxUrl(null)}
          role="dialog"
          aria-label="Review photo"
        >
          <button
            type="button"
            className="t-lightbox-close"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close"
          >
            ✕
          </button>
          <img src={lightboxUrl} alt="Review" />
        </div>
      )}
    </section>
  );
}
