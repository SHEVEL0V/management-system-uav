export type RequestStatus =
  | "new"
  | "approved"
  | "in_progress"
  | "completed"
  | "rejected";

export type RequestTask = {
  id: string;
  label: string;
  done: boolean;
  completedByName: string | null;
  completedAt: string | null;
};

export type UnitRequest = {
  id: string;
  unitId: string;
  unitName: string;
  modelId: string;
  modelName: string;
  stackId: string | null;
  stackName: string | null;
  droneSerial: string | null;
  requestedDate: string;
  note: string;
  status: RequestStatus;
  tasks: RequestTask[];
  createdByName: string;
};
