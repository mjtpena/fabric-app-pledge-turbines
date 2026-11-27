import { BarChart3, BookOpen, Compass, Info, PlusCircle, Wind } from 'lucide-react';
import { mountApp } from '@x10/shared/runtime';

import { App } from './App';
import { config } from './app.config';
import './index.css';

const ICONS = [
  <Compass key="farm" size={16} />,
  <PlusCircle key="hub" size={16} />,
  <Wind key="anemometer" size={16} />,
  <BookOpen key="factors" size={16} />,
  <BarChart3 key="yield" size={16} />,
  <Info key="about" size={16} />,
];

const nav = config.nav.map((item, idx) => ({ ...item, icon: ICONS[idx] }));

mountApp({ ...config, nav }, <App />);
