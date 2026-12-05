# Decoration placement

Ornaments start with TreeModel.candidates('ornament'). Sort by a seeded score and collect the candidates into height bands and azimuth sectors. Traverse the sectors in round-robin order to keep early quality subsets balanced across the front and back. Clamp the radius against sampled branch clearance. Reject colliding spheres by querying the candidate cell and its 26 immediate neighbors. The cell size bounds the size of the search for the current radius budget.

The ornament radius targets sampled free space, so sparse trees may have fewer ornaments than the tier capacity. The light path follows the crown envelope and nearby protruding light attachment points. Its approximation can still leave short lengths of wire spanning gaps in a sparse branch cluster.

The existing EnvironmentLayout gift circle, character spawn and path constrain gifts. Planar box projections account for rotation when screening each footprint. The terrain supplies height and orientation. Stacked gifts reference their support explicitly. Props use terrain-snapped positions within the foreground clearing.
