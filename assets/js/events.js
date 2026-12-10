window.addEventListener('load', e => {
  const events = document.getElementById("upcoming-events").children
  let today = new Date()
  today.setHours(0, 0, 0)
  for (const event of events){
    let eventDate = Date.parse(event.dataset.eventStart)
    if (eventDate < today.getTime()){
      event.classList.add('hidden')
    }
  }
  // check if all events are hidden and display no results element
  const upcomingEvents = document.querySelectorAll('#upcoming-events > :not(.hidden)')
  if (upcomingEvents.length == 0){
    const p = document.createElement('p')
    p.classList.add('my-8', 'md:col-span-4')
    p.innerHTML = 'No upcoming events right now. <a class="link font-bold" href="#all-events">Browse all past events</a>, many with recordings.'
    document.getElementById("upcoming-events").appendChild(p)
  }

})
