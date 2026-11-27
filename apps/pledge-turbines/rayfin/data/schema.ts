import { ActivityLog } from './ActivityLog.js';
import { AppMarker } from './AppMarker.js';
import { EmissionFactor } from './EmissionFactor.js';
import { Person } from './Person.js';
import { Pledge } from './Pledge.js';

export type AppSchema = {
  Person: Person;
  AppMarker: AppMarker;
  EmissionFactor: EmissionFactor;
  Pledge: Pledge;
  ActivityLog: ActivityLog;
};

export const schema = [Person, AppMarker, EmissionFactor, Pledge, ActivityLog];
