import type {CalendarConfig,CalendarQuery,OccupiedInterval} from "../../apps/web/src/domain/calendar.ts";
export const calendar:CalendarConfig={
 artistId:"artist-a",revision:"revision-one",timeZone:"America/Los_Angeles",
 weekly:[{weekday:1,startMinute:600,endMinute:1080}],exceptions:[],
 customDuration:{minimum:60,maximum:360,increment:30},startIncrement:30,
 bufferBefore:15,bufferAfter:30,minimumNotice:0,bookingHorizon:1440*60,
};
// Monday Jan 7 2030, Pacific standard time. 10:00–18:00 local.
export const query:CalendarQuery={artistId:"artist-a",now:"2030-01-07T00:00:00.000Z",window:{start:"2030-01-07T18:00:00.000Z",end:"2030-01-08T02:00:00.000Z"},duration:{kind:"custom",minutes:120}};
export const busy:OccupiedInterval={artistId:"artist-a",kind:"confirmed",range:{start:"2030-01-07T19:00:00.000Z",end:"2030-01-07T20:00:00.000Z"}};
