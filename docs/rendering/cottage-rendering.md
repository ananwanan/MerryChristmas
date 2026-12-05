# Cottage rendering

The cabin uses generated woodgrain, rounded log courses with staggered corners, a stone foundation, a planked door, shutters and layered windows. All geometry uses metric dimensions and shares the terrain foundation height. Separate window panes, dark mullions and curtains create depth in front of a warm diffuse-emissive backing. The windows contribute a single unshadowed practical.

The pitched roof has trim, fascia and a separate lofted snow surface. Eave displacement, a rolled snow rim and small icicles break the edge. The chimney is built from staggered stone courses, a recessed opening and a snowy cap. A wreath, stair treads and eave bulbs complete the front. The parts are merged by material so repeated logs, trims or panes share geometry registrations and draws.

One depth-tested point batch simulates the plume. Seeded birth phases spread puffs through a continuous ten-second life. Upward drift, turbulence, widening and fading all use the shared clock. Horizontal motion uses the same `windDisplacement` shader as snowfall. The shader softens the puff edges and fog tints the upper plume. The cottage and smoke can be evaluated independently in the environment controls.
