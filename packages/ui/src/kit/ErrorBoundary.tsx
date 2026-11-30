import { Component, type ComponentChildren } from "preact";
import { t, type Locale } from "@guildmark/core";
import { CodexButton } from "./Buttons";

export interface PanelErrorBoundaryProps {
  readonly locale: Locale;
  readonly onClose?: () => void;
  readonly children?: ComponentChildren;
}

/** A render bug closes only its own panel, never the whole game. */
export class PanelErrorBoundary extends Component<PanelErrorBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static override getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error("panel render failed", error);
  }

  private readonly dismiss = () => {
    this.setState({ failed: false });
    this.props.onClose?.();
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div class="gm-window gm-card gm-panel-error" role="alert">
        <p>{t("error.panel_recovered", this.props.locale)}</p>
        <CodexButton variant="secondary" onClick={this.dismiss}>
          {t("error.dismiss", this.props.locale)}
        </CodexButton>
      </div>
    );
  }
}
