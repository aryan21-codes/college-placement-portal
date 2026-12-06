import { MessageSquare } from 'lucide-react';
import './HelpWidget.css';

function HelpWidget() {
  return (
    <div className="floating-help-widget">
      <div className="help-speech-bubble">
        <p className="bubble-greeting">Hey there!</p>
        <p className="bubble-subtext">How can we help you?</p>
      </div>
      <button className="help-icon-button" aria-label="Open chat help">
        <MessageSquare size={22} fill="white" />
      </button>
    </div>
  );
}

export default HelpWidget;
