import React from "react";

import { invokeTourAbort } from "../../utils/tourAbortBridge";
import { forceCleanDriverDom } from "../../utils/tourDomCleanup";
import { closeVistaPreviaModal } from "../../utils/tourPreviewModal";

export default class TourErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    try {
      closeVistaPreviaModal();
      forceCleanDriverDom();
      invokeTourAbort(error);
    } catch {
      forceCleanDriverDom();
    }
    this.setState({ hasError: false });
  }

  render() {
    return this.props.children;
  }
}