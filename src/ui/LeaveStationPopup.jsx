import { Pic, Popup } from './v5.jsx';
import { sfx } from '../audio.js';
import { useT } from '../i18n.js';
import { V5_ART } from '../board/sprites.js';

export default function LeaveStationPopup({ onStay, onExit }) {
  const t = useT();
  const title = t('leaveTitle');

  return (
    <Popup dw={1206} dh={1305} o={[0, 0]} close={[1048, 543, 1184, 679]}
      onClose={onStay} dismissOnBackdrop label={title} className="leave-station">
      <img className="v5pic leave-station-art" src={`${V5_ART}frame-leave-station.webp`} alt="" draggable="false" />
      <h3>{title}</h3>
      <div className="leave-station-body">
        <p>{t('leaveText')}</p>
        <div className="leave-station-actions">
          <button className="leave-stay" onClick={() => { sfx.click(); onStay(); }}>
            <Pic name="sbtn-green" />
            <span>{t('stayHere')}</span>
          </button>
          <button className="leave-exit" onClick={() => { sfx.click(); onExit(); }}>
            <Pic name="btn-red" />
            <span>{t('leaveLevel')}</span>
          </button>
        </div>
      </div>
    </Popup>
  );
}
