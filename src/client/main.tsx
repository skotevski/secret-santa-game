import { createRoot } from 'react-dom/client';
import { GreyboxPhone } from './greybox/GreyboxPhone';
import { GreyboxTv } from './greybox/GreyboxTv';
import { HostApp } from './HostApp';
import { PhoneApp } from './PhoneApp';
import './styles.css';

function App() {
  const path = window.location.pathname;
  if (path.startsWith('/host')) return <HostApp />;
  if (path.startsWith('/tv')) return <GreyboxTv />;
  const play = path.match(/^\/play\/([A-Za-z]+)/);
  if (play) return <GreyboxPhone room={play[1].toUpperCase()} />;
  const m = path.match(/^\/join\/([A-Za-z]+)/);
  if (m) return <PhoneApp room={m[1].toUpperCase()} />;
  return (
    <div className="ended">
      <h1>Team Board Game</h1>
      <p>Scan the QR code on the shared screen to join, or open the host link printed in the terminal.</p>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
