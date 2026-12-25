import React from 'react';
import HayagrivaLogo from './HayagrivaLogo';

/**
 * Unified official Hayagriva Tutorials header for printable & shareable
 * Academic Scorecards and Fee Payment Receipts.
 * Uses explicit inline styles alongside classes so html2canvas renders colors faithfully.
 */
export default function InstitutionalCardHeader({
  documentTitle = 'Student Performance Assessment Report',
  showMathsTag = false
}) {
  return (
    <div style={{ textAlign: 'center', marginBottom: '14px' }}>
      {/* Top Official Hayagriva Navy (#052B76) & Green (#379330) Accent Bar */}
      <div
        style={{
          height: '5px',
          width: '100%',
          borderRadius: '4px',
          background: 'linear-gradient(90deg, #052B76 0%, #052B76 58%, #379330 100%)',
          marginBottom: '14px'
        }}
      />

      {/* Logo Emblem + Hayagriva Tutorials Wordmark */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          marginBottom: '4px',
          flexWrap: 'wrap'
        }}
      >
        <HayagrivaLogo size={42} showText={false} showGlow={false} />
        <div style={{ textAlign: 'left', lineHeight: 1.15 }}>
          <div
            style={{
              fontFamily: "'Times New Roman', Georgia, serif",
              fontSize: '1.3rem',
              fontWeight: 800,
              letterSpacing: '0.05em',
              color: '#052B76',
              textTransform: 'uppercase'
            }}
          >
            HAYAGRIVA{' '}
            <span
              style={{
                color: '#379330',
                fontFamily: 'Outfit, sans-serif',
                fontWeight: 700,
                letterSpacing: '0.08em'
              }}
            >
              TUTORIALS
            </span>
          </div>
          <div
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              letterSpacing: '0.16em',
              color: '#052B76',
              marginTop: '2px'
            }}
          >
            LEARN <span style={{ color: '#379330' }}>•</span> GROW <span style={{ color: '#379330' }}>•</span> SUCCEED
          </div>
        </div>
      </div>

      {/* Center Address & Contact */}
      <div style={{ fontSize: '0.73rem', color: '#475569', fontWeight: 600, marginTop: '4px' }}>
        8-3-825/5/5/2, Yellareddyguda, Srinagar Colony, Hyderabad - 500073
      </div>
      <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '2px' }}>
        Classes 1 to X (State, CBSE &amp; ICSE) • 📞 9848266892 / 9849473251
      </div>

      {showMathsTag && (
        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#379330', marginTop: '4px' }}>
          ★ SPECIAL FOCUS ON MATHEMATICS: Strong Concepts • Smart Methods • Better Results
        </div>
      )}

      {/* Document Type Pill */}
      <div
        style={{
          display: 'inline-block',
          marginTop: '10px',
          padding: '4px 14px',
          borderRadius: '9999px',
          background: 'rgba(5, 43, 118, 0.07)',
          border: '1px solid rgba(5, 43, 118, 0.22)',
          color: '#052B76',
          fontSize: '0.74rem',
          fontWeight: 700,
          letterSpacing: '0.03em',
          textTransform: 'uppercase'
        }}
      >
        {documentTitle}
      </div>

      <div
        style={{
          borderBottom: '2px dashed #cbd5e1',
          marginTop: '12px'
        }}
      />
    </div>
  );
}
