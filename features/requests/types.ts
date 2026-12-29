export type RequestStatus =
  | "new"
  | "approved"
  | "in_progress"
  | "completed"
  | "rejected";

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
  createdByName: string;
};
