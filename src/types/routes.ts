export type Coordinate = [number, number];

export type RouteOption = {
  name: string;
  distance: string;
  time: string;
  extra: string;
  level: string;
  color: string;
  points: Coordinate[];
  parkRisk: "Avoids parks" | "Crosses park";
};

export type RouteCollection = Record<"fastest" | "safer", RouteOption>;

export type ParkDataStatus = "loading" | "loaded" | "unavailable";
