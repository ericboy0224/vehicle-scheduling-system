module.exports = [
  {
    id: 'scene2',
    intro: {
      title: 'Block Configuration',
      text: 'Set how long a vehicle needs to cross each block, and see the effect before anything saves.',
    },
    steps: {
      map: {
        title: 'The track map on top',
        body: 'Three stations with two platforms each, and the yard, where vehicles park and charge.',
      },
      tags: {
        title: 'Tags show the direction',
        body: 'One arrow: one-way track. Two arrows: both ways.',
      },
      groups: {
        title: 'Interlock groups',
        body: 'Each colored band is one group. Only one vehicle may be on its blocks at a time.',
      },
      hover: {
        title: 'Point at a row',
        body: 'Its block lights up on the map with a blue ring.',
      },
      click: {
        title: 'Click a block',
        body: 'Its row gets the focus, ready to type.',
      },
      invalid: {
        title: 'A wrong value is caught',
        body: 'Zero seconds is not allowed. The block turns red, and Submit stays off.',
      },
      valid: {
        title: 'A valid change',
        body: 'Sixty seconds is a valid value. The block turns amber until it is saved.',
      },
      blocked: {
        title: 'A conflict stops Apply',
        body: 'At 60 s, vehicles would still be busy when their next run starts. Apply stays off.',
      },
      impact: {
        title: 'See which services move',
        body: 'At 28 s, the dialog lists each service whose times change, by start time.',
      },
      more: {
        title: 'The rest, counted',
        body: 'Eight rows show, and one line counts the others. No new conflict.',
      },
      apply: {
        title: 'Saved safely',
        body: 'The system checks again at the moment it saves.',
      },
      leave: {
        title: 'No lost work',
        body: 'Leaving with an unsaved change asks first.',
      },
      discard: {
        title: 'Stay, then discard',
        body: 'The planner drops the draft on purpose. B6 keeps 28 s.',
      },
    },
  },
  {
    id: 'scene3',
    intro: {
      title: 'Block Configuration in two tabs',
      text: 'Two planners always see the same saved traversal times.',
    },
    steps: {
      both: {
        title: 'Two tabs, one block',
        body: 'Both tabs show block B14 at 30 s.',
      },
      save: {
        title: 'Saved on the right',
        body: 'The right tab saves 32 s for B14.',
      },
      update: {
        title: 'Updated on the left',
        body: 'The left tab reads the new time with no reload.',
      },
    },
  },
  {
    id: 'scene4',
    intro: {
      title: 'Schedule Editor: build a service',
      text: 'Plan one run of one vehicle on the track map, with every rule checked as you go.',
    },
    steps: {
      list: {
        title: 'A real day of service',
        body: 'A run every five minutes from 8 a.m. to 6 p.m., plus four evening runs.',
      },
      vehicle: {
        title: 'Pick a vehicle and a time',
        body: 'Vehicle V5 starts at 19:30.',
      },
      map: {
        title: 'Click to build the path',
        body: 'The path starts in the yard. Only valid next places respond.',
      },
      reset: {
        title: 'Reset starts over',
        body: 'For a new service, Reset clears the path.',
      },
      invalid: {
        title: 'A wrong click does nothing',
        body: 'P3A cannot be reached from P1B, so the click is ignored.',
      },
      arrows: {
        title: 'Arrows guide the way',
        body: 'The tag arrows show which way each block runs.',
      },
      undo: {
        title: 'Undo one step',
        body: 'B7 leads to P3A, but the planner wants P3B.',
      },
      home: {
        title: 'Back to the yard',
        body: 'The path ends in the yard, where V5 can charge.',
      },
      stop: {
        title: 'Set the stop times',
        body: 'Each stop lasts 60 s. The stop at P2A becomes 45 s.',
      },
      times: {
        title: 'Times worked out for you',
        body: 'Arrival and departure at every place, from the start time and the block times.',
      },
      ok: {
        title: 'No new conflict',
        body: 'Every safety rule passes, so Save is on.',
      },
      saved: {
        title: 'Saved',
        body: 'The new service is in the list under V5.',
      },
    },
  },
  {
    id: 'scene5',
    intro: {
      title: 'Schedule Editor: safety checks',
      text: 'No vehicle is ever in two places, no two vehicles share track, and no battery runs too low.',
    },
    steps: {
      overlap: {
        title: 'Mistake 1: double duty',
        body: 'V5 already runs from 19:30. This service starts at 19:32.',
      },
      overlapBlocked: {
        title: 'Blocked: overlap',
        body: 'One vehicle cannot run two services at once. Save stays off.',
      },
      jump: {
        title: 'Mistake 2: a jump',
        body: 'V5 ends its last run in the yard, but this service starts at P1B.',
      },
      jumpBlocked: {
        title: 'Blocked: continuity',
        body: 'A vehicle cannot jump from one place to another. Save stays off.',
      },
      shared: {
        title: 'Mistake 3: shared track',
        body: 'V6 enters B2 at 07:59:45, while V1 is on B1.',
      },
      sharedBlocked: {
        title: 'Blocked: occupancy',
        body: 'Only one vehicle may be in an interlock group at a time.',
      },
      battery: {
        title: 'Mistake 4: low battery',
        body: 'A battery level starts at 80 and drops 1 on each block. V4 is at 31.',
      },
      batteryBlocked: {
        title: 'Blocked: low battery',
        body: 'V4 would fall below 30 on the track. Save stays off.',
      },
    },
  },
  {
    id: 'scene6',
    intro: {
      title: 'Schedule Editor: edit and delete',
      text: 'Change or remove a service, with the same checks as a new one.',
    },
    steps: {
      edit: {
        title: 'Edit a service',
        body: 'Start at 19:40, and stop 90 s at P2A.',
      },
      marked: {
        title: 'Changes are marked',
        body: 'Every time that moves is marked. No new conflict.',
      },
      leave: {
        title: 'No lost input',
        body: 'A click on another page asks first while the drawer has unsaved input.',
      },
      stay: {
        title: 'Stay, then save',
        body: 'The input is still there. Save keeps it.',
      },
      saved: {
        title: 'Same service, new times',
        body: 'The service keeps its number.',
      },
      remove: {
        title: 'Delete with a check',
        body: 'The dialog checks the schedule without this service first.',
      },
      gone: {
        title: 'Deleted',
        body: 'V4 now ends its loops at 18:33:54, then goes back to the yard.',
      },
    },
  },
  {
    id: 'scene7',
    intro: {
      title: 'Schedule Editor: find a service',
      text: 'Find any service among hundreds by number, vehicle, place, or time.',
    },
    steps: {
      search: {
        title: 'Search by anything',
        body: 'Type a service number, a vehicle, a node, or a station.',
      },
      chip: {
        title: 'Pick a vehicle',
        body: 'A vehicle chip keeps only the services of that vehicle.',
      },
      time: {
        title: 'Limit the time',
        body: 'From and To keep the services that run in that hour.',
      },
      count: {
        title: 'Always know how many',
        body: 'The count shows the matches out of the whole schedule.',
      },
      reload: {
        title: 'Kept after a reload',
        body: 'The filter lives in the page address. Reload and Back keep it.',
      },
      empty: {
        title: 'No match, clearly said',
        body: 'V2 never stops at P3B. The page says why nothing matches.',
      },
      clear: {
        title: 'Clear filters',
        body: 'One click brings back every service.',
      },
    },
  },
  {
    id: 'scene8',
    intro: {
      title: 'Schedule Viewer',
      text: 'See the whole day at a glance, with every label readable at every time scale.',
    },
    steps: {
      chart: {
        title: 'One row per vehicle',
        body: 'Each bar is one service. The chart is wider than the screen, so labels stay readable.',
      },
      now: {
        title: 'Follow-now',
        body: 'The red line is the current time. The tour sets the clock to 10:30. The chart keeps the line in view.',
      },
      scale: {
        title: 'Three time scales',
        body: '30, 15, or 5 minutes between ticks.',
      },
      scroll: {
        title: 'Scroll by hand',
        body: 'A manual scroll turns follow-now off.',
      },
      back: {
        title: 'Back to now',
        body: 'The Now button turns follow-now on again.',
      },
      strip: {
        title: 'The whole day above',
        body: 'Drag the window in the overview strip to jump anywhere.',
      },
    },
  },
  {
    id: 'focus',
    intro: {
      title: 'Schedule Viewer: one service',
      text: 'Pick one service on the chart and see every detail, without losing your place.',
    },
    steps: {
      select: {
        title: 'One click, one service',
        body: 'The bar turns dark. A card shows its path and the stop time at each platform.',
      },
      move: {
        title: 'Only one at a time',
        body: 'A click on another bar moves the selection and the card.',
      },
      keys: {
        title: 'Keys work too',
        body: 'The chart is one Tab stop. Left and Right move between the runs of one vehicle.',
      },
      table: {
        title: 'Show in table',
        body: 'The page scrolls to the row of the service and opens its stops.',
      },
      pill: {
        title: 'Short runs stay findable',
        body: 'A thirty-second run to or from the yard shows its number in a small tag beside the bar.',
      },
      tiny: {
        title: 'A click zooms in',
        body: 'A click on a thin bar picks a closer time scale and centers the run.',
      },
      back: {
        title: 'Escape goes back',
        body: 'The card closes, and the chart returns to the earlier view.',
      },
      zoom: {
        title: 'Zoom to service',
        body: 'The card can bring any service close.',
      },
      edit: {
        title: 'Edit service',
        body: 'The Schedule Editor opens with this service in the drawer.',
      },
    },
  },
  {
    id: 'scene9',
    intro: {
      title: 'Live updates',
      text: 'A saved change shows on every open page at once, with no reload.',
    },
    steps: {
      two: {
        title: 'Two pages, one schedule',
        body: 'The editor on the left. The viewer on the right shows 204 services.',
      },
      add: {
        title: 'Add on the left',
        body: 'A new V5 service at 20:00, out to P1B and back to the yard.',
      },
      update: {
        title: 'Updated on the right',
        body: 'The viewer now shows 205 services, with no reload.',
      },
    },
  },
  {
    id: 'scene10',
    intro: {
      title: 'Conflict report',
      text: 'If bad data ever gets in from outside the app, the system shows it in red.',
    },
    steps: {
      clean: {
        title: 'No conflict today',
        body: 'No red banner: the schedule has no conflict.',
      },
      insert: {
        title: 'A change from outside',
        body: 'The tour now puts a conflicting service straight into the database, past every check of the app.',
      },
      banner: {
        title: 'Reported in red',
        body: 'Two vehicles in one interlock group at the same time.',
      },
      strip: {
        title: 'Never out of sight',
        body: 'The overview strip has a mark for each conflict.',
      },
      bars: {
        title: 'Marked bars',
        body: 'Both services in the conflict are marked.',
      },
    },
  },
  {
    id: 'scene11',
    intro: {
      title: 'Playback',
      text: 'Play the day on the track map at a faster speed and follow every vehicle and its battery.',
    },
    steps: {
      summary: {
        title: 'The day in one line',
        body: 'Playback says up front that the schedule has one conflict.',
      },
      slider: {
        title: 'Jump to any time',
        body: 'Drag the time slider to 09:58.',
      },
      play: {
        title: 'Play at 60 times',
        body: 'One second shows one minute. Each orange mark is a vehicle.',
      },
      tags: {
        title: 'Marks beside the tags',
        body: 'A vehicle on a block sits beside its tag, never on it.',
      },
      table: {
        title: 'Every vehicle at a glance',
        body: 'Its service, its place, and its battery level.',
      },
      fast: {
        title: 'Faster',
        body: 'At 300 times, each second shows five minutes.',
      },
      yard: {
        title: 'Charging in the yard',
        body: 'V2 waits in the yard between shifts and charges.',
      },
      battery: {
        title: 'The charge rate',
        body: 'One unit every 12 seconds in the yard, up to 100.',
      },
      conflict: {
        title: 'The conflict on the map',
        body: 'Just before noon, blocks B1 and B2 turn red.',
      },
      changed: {
        title: 'Schedule changed',
        body: 'The bad service was deleted elsewhere. Playback offers to reload.',
      },
      reload: {
        title: 'Reload',
        body: 'The new schedule loads. The time and the speed stay.',
      },
    },
  },
  {
    id: 'yard',
    intro: {
      title: 'Yard return warning',
      text: 'A vehicle that ends its day outside the yard gets a yellow warning, because it cannot charge there overnight.',
    },
    steps: {
      add: {
        title: 'A last run that ends out',
        body: 'V5 at 20:30, from the yard to P1B, with no run back.',
      },
      note: {
        title: 'A yellow note',
        body: 'V5 would end the day at P1B, not in the yard.',
      },
      save: {
        title: 'A warning never blocks',
        body: 'Save stays on. The next run back to the yard can come later.',
      },
      saved: {
        title: 'Marked in the list',
        body: 'The list counts one warning. A yellow mark shows its service.',
      },
      viewer: {
        title: 'A yellow banner',
        body: 'The Schedule Viewer names the warning. Red stays for real conflicts.',
      },
      bar: {
        title: 'A yellow mark on the bar',
        body: 'The last run of V5 has a yellow mark at the end of the day.',
      },
      playback: {
        title: 'Yellow in Playback',
        body: 'At the end of the day, V5 waits at P1B, and the platform is yellow.',
      },
      remove: {
        title: 'Delete the run',
        body: 'The planner deletes the run. The dialog checks first.',
      },
      gone: {
        title: 'No warning left',
        body: 'Every vehicle ends the day in the yard again.',
      },
    },
  },
  {
    id: 'scene12',
    intro: {
      title: 'Schedule generation',
      text: 'Build a whole day without conflicts from one departure interval and a time window.',
    },
    steps: {
      minimum: {
        title: 'The shortest safe interval',
        body: 'The drawer shows the shortest interval the system can build.',
      },
      short: {
        title: 'Too short is refused',
        body: 'Three minutes is below the minimum. Nothing is built.',
      },
      preview: {
        title: 'Preview first',
        body: 'Every 5 minutes, 8 a.m. to 6 p.m. Nothing is saved yet.',
      },
      chart: {
        title: 'The same clear chart',
        body: 'The preview uses the chart of the Schedule Viewer. Each bar keeps its true length.',
      },
      scale: {
        title: 'Zoom in for detail',
        body: 'At 15 minutes between ticks, each run shows where it starts and ends.',
      },
      strip: {
        title: 'The whole day above',
        body: 'Drag the window in the overview strip to jump to any hour.',
      },
      wait: {
        title: 'Short waits at each station',
        body: 'No passenger waits more than five minutes.',
      },
      replace: {
        title: 'Replace the whole day',
        body: 'The dialog says how many services go away.',
      },
      done: {
        title: 'A new day',
        body: 'Three vehicles, 200 services, no conflict, and no warning.',
      },
    },
  },
];
